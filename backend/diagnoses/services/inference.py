import json
import logging
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path

import numpy as np
from django.conf import settings
from PIL import Image, ImageOps

from catalog.models import Condition
from diagnoses.models import Diagnosis

logger = logging.getLogger(__name__)


class InferenceUnavailable(RuntimeError):
    pass


@lru_cache(maxsize=1)
def _load_model(model_dir: str):
    model_path = Path(model_dir)
    model_file = model_path / "model.keras"
    metadata_file = model_path / "metadata.json"
    if not model_file.is_file() or not metadata_file.is_file():
        raise InferenceUnavailable("No hay un modelo publicado disponible.")
    try:
        import tensorflow as tf
    except ImportError as error:
        raise InferenceUnavailable("TensorFlow no está instalado en el servidor.") from error
    metadata = json.loads(metadata_file.read_text(encoding="utf-8"))
    return tf.keras.models.load_model(model_file, compile=False), metadata


def model_is_loaded() -> bool:
    return _load_model.cache_info().currsize > 0


def model_is_configured() -> bool:
    model_dir = settings.MODEL_DIR
    return (
        (model_dir / "model.keras").is_file()
        and (model_dir / "metadata.json").is_file()
        and find_spec("tensorflow") is not None
    )


def _prepare_image(image_path: str | Path) -> np.ndarray:
    with Image.open(image_path) as source:
        image = ImageOps.exif_transpose(source).convert("RGB")
    width, height = image.size
    scale = 256 / min(width, height)
    resized = image.resize(
        (round(width * scale), round(height * scale)),
        Image.Resampling.LANCZOS,
    )
    left = (resized.width - 256) // 2
    top = (resized.height - 256) // 2
    image = resized.crop((left, top, left + 256, top + 256))
    left = (256 - 224) // 2
    image = image.crop((left, left, left + 224, left + 224))
    return np.asarray(image, dtype=np.float32)[None, ...]


def predict_image(image_path: str | Path) -> dict:
    model, metadata = _load_model(str(settings.MODEL_DIR.resolve()))
    batch = _prepare_image(image_path)
    logits = np.asarray(model.predict(batch, verbose=0)).reshape(-1)
    temperature = float(metadata.get("temperature", 1.0))
    scaled = logits / max(temperature, 1e-6)
    scaled -= scaled.max()
    probabilities = np.exp(scaled)
    probabilities /= probabilities.sum()
    indices = np.argsort(probabilities)[::-1][:5]
    idx_to_label = metadata["idx_to_label"]
    top_k = [
        {"label": idx_to_label[str(int(index))], "probability": float(probabilities[index])}
        for index in indices
    ]
    confidence = top_k[0]["probability"]
    threshold = float(metadata.get("threshold", settings.DIAGNOSIS_CONFIDENCE_THRESHOLD))
    is_smoke = bool(metadata.get("is_smoke", False))
    return {
        "label": top_k[0]["label"],
        "confidence": confidence,
        "top_k": top_k,
        "status": (
            "needs_review" if confidence < threshold or is_smoke else "completed"
        ),
        "model_run": metadata.get("run_name", ""),
        "model_is_smoke": is_smoke,
    }


def evaluate_diagnosis(diagnosis: Diagnosis) -> None:
    diagnosis.error_message = ""
    try:
        result = predict_image(diagnosis.image.path)
    except InferenceUnavailable:
        diagnosis.status = Diagnosis.Status.PENDING_MODEL
        diagnosis.error_message = "El modelo todavía no está disponible."
    except Exception:
        logger.exception("Falló la inferencia para la imagen %s", diagnosis.image.name)
        diagnosis.status = Diagnosis.Status.FAILED
        diagnosis.error_message = "No fue posible procesar la imagen."
    else:
        condition = Condition.objects.filter(unified_label=result["label"]).first()
        diagnosis.status = (
            Diagnosis.Status.NEEDS_REVIEW
            if result["model_is_smoke"] or condition is None
            else result["status"]
        )
        diagnosis.predicted_condition = condition
        diagnosis.confidence = result["confidence"]
        diagnosis.top_k = result["top_k"]
        diagnosis.model_run = result["model_run"]
        diagnosis.model_is_smoke = result["model_is_smoke"]
