import os
import subprocess
import sys
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import pytest
from accounts.models import User
from catalog.models import Condition, Crop, Recommendation
from diagnoses.models import Diagnosis
from diagnoses.services.image_validation import ImageValidationError, validate_image
from diagnoses.services.inference import InferenceUnavailable, _load_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from farms.models import Farm
from PIL import Image
from rest_framework.test import APIClient


def image_upload(
    name="leaf.png",
    *,
    image_format="PNG",
    size=(96, 80),
    mode="RGB",
    exif=None,
):
    image = Image.new(mode, size, color=(120, 180, 60) if mode != "L" else 100)
    output = BytesIO()
    image.save(output, format=image_format, exif=exif or b"")
    return SimpleUploadedFile(name, output.getvalue(), content_type=f"image/{image_format.lower()}")


@pytest.fixture
def producer(db):
    return User.objects.create_user(email="productor@example.test", password="clave-segura-123")


@pytest.fixture
def expert(db):
    return User.objects.create_user(
        email="experto@example.test", password="clave-segura-123", role=User.Role.EXPERT
    )


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture(autouse=True)
def isolate_media(settings):
    with TemporaryDirectory(prefix="verdia-test-media-") as directory:
        settings.MEDIA_ROOT = Path(directory)
        yield


def condition(label="apple__healthy", *, index=1):
    crop_slug, condition_slug = label.split("__")
    crop, _ = Crop.objects.get_or_create(slug=crop_slug, defaults={"name_es": crop_slug.title()})
    item, _ = Condition.objects.get_or_create(
        unified_label=label,
        defaults={
            "crop": crop,
            "condition": condition_slug,
            "is_healthy": condition_slug == "healthy",
            "model_index": index,
        },
    )
    return item


@pytest.mark.django_db
def test_register_login_me_and_admin_role_permissions(api_client):
    response = api_client.post(
        "/api/v1/auth/register",
        {"email": "new@example.test", "password": "clave-segura-123"},
        format="json",
    )
    assert response.status_code == 201
    login = api_client.post(
        "/api/v1/auth/login",
        {"email": "new@example.test", "password": "clave-segura-123"},
        format="json",
    )
    assert login.status_code == 200
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
    assert api_client.get("/api/v1/auth/me").data["email"] == "new@example.test"
    assert api_client.get("/api/v1/users").status_code == 403

    admin = User.objects.create_superuser(email="admin@example.test", password="admin-password")
    api_client.force_authenticate(admin)
    assert api_client.get("/api/v1/users").status_code == 200
    response = api_client.patch(
        f"/api/v1/users/{User.objects.get(email='new@example.test').pk}/role",
        {"role": "experto"},
        format="json",
    )
    assert response.status_code == 200


@pytest.mark.django_db
def test_authentication_errors_are_spanish(api_client):
    response = api_client.get("/api/v1/diagnoses")
    assert response.status_code == 401
    assert response.data == {"mensaje": "Se requiere autenticación."}


@pytest.mark.django_db
def test_password_reset_issues_single_use_link(api_client, producer, mailoutbox):
    response = api_client.post("/api/v1/auth/password-reset", {"email": producer.email}, format="json")
    assert response.status_code == 200
    assert len(mailoutbox) == 1
    link = next(line for line in mailoutbox[0].body.splitlines() if "/reset-password?" in line)
    query = parse_qs(urlsplit(link).query)
    payload = {"uid": query["uid"][0], "token": query["token"][0], "password": "Nueva-segura-9482"}
    endpoint = "/api/v1/auth/password-reset/confirm"
    assert api_client.post(endpoint, payload, format="json").status_code == 200
    assert api_client.post(endpoint, payload, format="json").status_code == 400
    producer.refresh_from_db()
    assert producer.check_password(payload["password"])


@pytest.mark.django_db
def test_recommendations_require_a_result_and_published_sources(api_client, producer):
    condition_record = condition()
    diagnosis = Diagnosis.objects.create(user=producer, predicted_condition=condition_record)
    recommendation = Recommendation.objects.create(
        condition=condition_record,
        title="Ejemplo de orientación",
        guidance="Texto de ejemplo para la prueba.",
        source_title="Fuente de prueba",
        source_url="https://example.test/reference",
    )
    api_client.force_authenticate(producer)
    endpoint = f"/api/v1/diagnoses/{diagnosis.pk}/recommendations"
    assert api_client.get(endpoint).data == {"state": "pending_result", "items": []}
    diagnosis.status = Diagnosis.Status.COMPLETED
    diagnosis.save()
    assert api_client.get(endpoint).data == {"state": "unavailable", "items": []}
    recommendation.active = True
    recommendation.save()
    published = api_client.get(endpoint).data
    assert published["state"] == "available"
    assert published["items"][0]["source_url"] == recommendation.source_url
    api_client.force_authenticate(User.objects.create_user(email="other@example.test"))
    assert api_client.get(endpoint).status_code == 404


@pytest.mark.parametrize(
    ("query", "field"),
    [
        ("page=invalid", "page"),
        ("page=0", "page"),
        ("page=-1", "page"),
        ("page_size=invalid", "page_size"),
        ("page_size=0", "page_size"),
        ("page_size=-1", "page_size"),
    ],
)
@pytest.mark.django_db
def test_history_rejects_invalid_pagination_in_spanish(api_client, producer, query, field):
    api_client.force_authenticate(producer)
    response = api_client.get(f"/api/v1/diagnoses?{query}")
    assert response.status_code == 400
    assert response.data["mensaje"] == "Los datos enviados no son válidos."
    assert field in response.data["detalles"]


def test_secret_key_is_required_when_debug_is_disabled():
    backend_dir = Path(__file__).resolve().parents[1]
    environment = os.environ.copy()
    environment.pop("DJANGO_SECRET_KEY", None)
    environment.pop("DJANGO_SETTINGS_MODULE", None)
    environment["DJANGO_DEBUG"] = "false"
    environment["PYTHONPATH"] = str(backend_dir)

    result = subprocess.run(
        [sys.executable, "-c", "import config.settings"],
        cwd=backend_dir,
        env=environment,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode != 0
    assert "ImproperlyConfigured" in result.stderr
    assert "DJANGO_SECRET_KEY" in result.stderr


@pytest.mark.django_db
def test_catalog_command_loads_all_mapping_classes(api_client):
    repo_root = Path(__file__).resolve().parents[1]
    call_command("load_class_mapping", str(repo_root / "outputs/class_mapping.json"))
    assert Condition.objects.count() == 93
    api_client.force_authenticate(User.objects.create_user(email="catalog@example.test"))
    assert api_client.get("/api/v1/conditions?crop=tomato").data["count"] == 10
    assert api_client.get("/api/v1/crops").data["count"] > 1


@pytest.mark.django_db
def test_farms_and_plots_are_scoped_to_their_owner(api_client, producer):
    other = User.objects.create_user(email="otro@example.test")
    own_farm = Farm.objects.create(owner=producer, name="Mi finca")
    Farm.objects.create(owner=other, name="Finca ajena")
    api_client.force_authenticate(producer)

    farms = api_client.get("/api/v1/farms/")
    assert farms.data["count"] == 1
    assert farms.data["results"][0]["id"] == own_farm.id
    plot = api_client.post(
        "/api/v1/plots/",
        {"farm": own_farm.id, "name": "Lote 1", "area_ha": "2.500"},
        format="json",
    )
    assert plot.status_code == 201
    assert api_client.get(f"/api/v1/farms/{Farm.objects.get(name='Finca ajena').id}/").status_code == 404


def test_image_validation_rejects_corrupt_unsupported_small_and_oversized():
    with pytest.raises(ImageValidationError, match="No se pudo leer"):
        validate_image(SimpleUploadedFile("bad.jpg", b"no es imagen"))
    with pytest.raises(ImageValidationError, match="Formato no compatible"):
        validate_image(image_upload("icon.bmp", image_format="BMP"))
    with pytest.raises(ImageValidationError, match="al menos"):
        validate_image(image_upload(size=(32, 80)))
    with pytest.raises(ImageValidationError, match="supera el límite"):
        validate_image(image_upload(), max_upload_mb=0)


def test_rgba_png_is_reencoded_as_rgb_jpeg_without_exif():
    exif = Image.Exif()
    exif[274] = 6
    source = image_upload(image_format="JPEG", mode="RGB", size=(96, 80), exif=exif)
    validated = validate_image(source)
    with Image.open(validated.content) as result:
        assert result.format == "JPEG"
        assert result.mode == "RGB"
        assert result.getexif() == {}
        assert result.size == (80, 96)

    rgba = validate_image(image_upload(mode="RGBA"))
    with Image.open(rgba.content) as result:
        assert result.format == "JPEG"
        assert result.mode == "RGB"


@pytest.mark.django_db
def test_missing_model_returns_pending_model_and_disclaimer(api_client, producer):
    api_client.force_authenticate(producer)
    with patch(
        "diagnoses.services.inference.predict_image",
        side_effect=InferenceUnavailable("No hay un modelo publicado disponible."),
    ):
        response = api_client.post(
            "/api/v1/diagnoses",
            {"image": image_upload()},
            format="multipart",
        )
    assert response.status_code == 202
    assert response.data["status"] == Diagnosis.Status.PENDING_MODEL
    assert response.data["disclaimer"].startswith("Herramienta de apoyo:")


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("predict_status", "smoke", "expected_status"),
    [
        ("completed", False, Diagnosis.Status.COMPLETED),
        ("needs_review", False, Diagnosis.Status.NEEDS_REVIEW),
        ("completed", True, Diagnosis.Status.NEEDS_REVIEW),
    ],
)
def test_prediction_status_and_smoke_model_route_to_review(
    api_client, producer, predict_status, smoke, expected_status
):
    predicted = condition()
    api_client.force_authenticate(producer)
    result = {
        "label": predicted.unified_label,
        "confidence": 0.91,
        "top_k": [{"label": predicted.unified_label, "probability": 0.91}],
        "status": predict_status,
        "model_run": "smoke-test",
        "model_is_smoke": smoke,
    }
    with patch("diagnoses.services.inference.predict_image", return_value=result):
        response = api_client.post(
            "/api/v1/diagnoses",
            {"image": image_upload()},
            format="multipart",
        )
    assert response.status_code == 201
    assert response.data["status"] == expected_status
    assert response.data["model_is_smoke"] is smoke
    assert response.data["predicted_label"] == predicted.unified_label


@pytest.mark.django_db
def test_history_filters_feedback_and_expert_review_flow(api_client, producer, expert):
    predicted = condition(index=2)
    corrected = condition("apple__scab", index=4)
    own = Diagnosis.objects.create(
        user=producer,
        image="diagnoses/test.jpg",
        status=Diagnosis.Status.NEEDS_REVIEW,
        predicted_condition=predicted,
        confidence=0.4,
        top_k=[{"label": predicted.unified_label, "probability": 0.4}],
    )
    other = User.objects.create_user(email="historial-ajeno@example.test")
    Diagnosis.objects.create(user=other, image="diagnoses/other.jpg")

    api_client.force_authenticate(producer)
    history = api_client.get("/api/v1/diagnoses?status=needs_review&search=apple")
    assert history.data["count"] == 1
    assert history.data["results"][0]["id"] == own.id
    assert history.data["results"][0]["final_condition"] is None
    assert api_client.get(f"/api/v1/diagnoses/{other.diagnoses.first().id}").status_code == 404
    feedback = api_client.post(
        f"/api/v1/diagnoses/{own.id}/feedback",
        {"is_correct": False, "comment": "No coincide"},
        format="json",
    )
    assert feedback.status_code == 201
    assert api_client.get("/api/v1/expert/queue").status_code == 403

    api_client.force_authenticate(expert)
    assert api_client.get("/api/v1/expert/queue").data["count"] == 1
    review = api_client.post(
        "/api/v1/expert/reviews",
        {"diagnosis": own.id, "final_condition": corrected.id, "notes": "Revisado"},
        format="json",
    )
    assert review.status_code == 201
    own.refresh_from_db()
    assert own.validation_status == Diagnosis.ValidationStatus.CORRECTED
    assert own.predicted_condition_id == predicted.id
    diagnosis = api_client.get(f"/api/v1/diagnoses/{own.id}").data
    assert diagnosis["predicted_condition"] == predicted.id
    assert diagnosis["final_condition"] == corrected.id


@pytest.mark.django_db
def test_expert_review_confirms_matching_condition(api_client, producer, expert):
    predicted = condition(index=2)
    diagnosis = Diagnosis.objects.create(
        user=producer,
        image="diagnoses/confirmed.jpg",
        status=Diagnosis.Status.NEEDS_REVIEW,
        predicted_condition=predicted,
    )
    api_client.force_authenticate(expert)
    response = api_client.post(
        "/api/v1/expert/reviews",
        {"diagnosis": diagnosis.id, "final_condition": predicted.id},
        format="json",
    )
    assert response.status_code == 201
    diagnosis.refresh_from_db()
    assert diagnosis.validation_status == Diagnosis.ValidationStatus.CONFIRMED
    assert diagnosis.predicted_condition_id == predicted.id
    serialized = api_client.get(f"/api/v1/diagnoses/{diagnosis.id}").data
    assert serialized["predicted_condition"] == predicted.id
    assert serialized["final_condition"] == predicted.id


@pytest.mark.integration
@pytest.mark.django_db
def test_smoke_model_predicts_a_real_processed_image(settings):
    pytest.importorskip("tensorflow")
    repo_root = Path(__file__).resolve().parents[1]
    manifest = repo_root / "outputs" / "processed_manifest.csv"
    if not (settings.MODEL_DIR / "model.keras").is_file() or not manifest.is_file():
        pytest.skip("No están presentes el modelo smoke y el manifiesto procesado.")
    import pandas as pd

    row = pd.read_csv(manifest).query("recommended_split == 'test'").iloc[0]
    image_path = repo_root / "datasets_processed" / row["processed_rel_path"]
    if not image_path.is_file():
        pytest.skip("No está presente la imagen procesada del test.")
    _load_model.cache_clear()
    from diagnoses.services.inference import predict_image

    prediction = predict_image(image_path)
    assert prediction["label"]
    assert prediction["model_is_smoke"] is True
    assert prediction["status"] == Diagnosis.Status.NEEDS_REVIEW
