import logging

from accounts.permissions import IsExpertOrAdmin
from catalog.models import Condition
from django.conf import settings
from django.db.models import Q
from django.http import FileResponse
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from diagnoses.models import Diagnosis
from diagnoses.serializers import (
    DiagnosisSerializer,
    ExpertReviewSerializer,
    FeedbackSerializer,
)
from diagnoses.services.image_validation import ImageValidationError, validate_image
from diagnoses.services.inference import (
    InferenceUnavailable,
    model_is_loaded,
    predict_image,
)

logger = logging.getLogger(__name__)


def _positive_query_integer(request, name, default):
    value = request.query_params.get(name)
    if value is None:
        return default
    try:
        parsed = int(value)
    except (TypeError, ValueError) as error:
        raise ValidationError({name: "Debe ser un número entero mayor que cero."}) from error
    if parsed < 1:
        raise ValidationError({name: "Debe ser un número entero mayor que cero."})
    return parsed


class HealthView(APIView):
    permission_classes = (AllowAny,)

    def get(self, request):
        return Response({"status": "ok", "model_loaded": model_is_loaded()})


class DiagnosisListCreateView(APIView):
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        queryset = Diagnosis.objects.select_related("plot", "predicted_condition")
        user = self.request.user
        if user.role not in {"experto", "admin"}:
            queryset = queryset.filter(user=user)
        params = self.request.query_params
        for field in ("status", "validation_status"):
            value = params.get(field)
            if value:
                queryset = queryset.filter(**{field: value})
        for field in ("plot",):
            value = params.get(field)
            if value:
                queryset = queryset.filter(**{f"{field}_id": value})
        crop = params.get("crop")
        if crop:
            queryset = queryset.filter(predicted_condition__crop__slug=crop)
        date_from = params.get("date_from")
        date_to = params.get("date_to")
        if date_from:
            queryset = queryset.filter(created_at__date__gte=date_from)
        if date_to:
            queryset = queryset.filter(created_at__date__lte=date_to)
        search = params.get("search")
        if search:
            queryset = queryset.filter(
                Q(predicted_condition__unified_label__icontains=search)
                | Q(plot__name__icontains=search)
            )
        return queryset

    def get(self, request):
        queryset = self.get_queryset()
        page = _positive_query_integer(request, "page", 1)
        page_size = min(_positive_query_integer(request, "page_size", 20), 100)
        start = max(0, (page - 1) * page_size)
        results = queryset[start : start + page_size]
        return Response(
            {
                "count": queryset.count(),
                "page": page,
                "page_size": page_size,
                "results": DiagnosisSerializer(results, many=True, context={"request": request}).data,
            }
        )

    def post(self, request):
        upload = request.FILES.get("image")
        if upload is None:
            return Response(
                {"mensaje": "Debes adjuntar una imagen."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        plot = None
        plot_id = request.data.get("plot_id")
        if plot_id:
            from farms.models import Plot

            plot = Plot.objects.filter(pk=plot_id).first()
            if plot is None or (
                request.user.role != "admin" and plot.farm.owner_id != request.user.id
            ):
                return Response(
                    {"mensaje": "La parcela no existe o no tienes acceso."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
        try:
            validated = validate_image(upload, max_upload_mb=settings.MAX_UPLOAD_MB)
        except ImageValidationError as error:
            return Response({"mensaje": str(error)}, status=status.HTTP_400_BAD_REQUEST)

        diagnosis = Diagnosis.objects.create(user=request.user, plot=plot)
        diagnosis.image.save(validated.name, validated.content, save=False)
        try:
            result = predict_image(diagnosis.image.path)
        except InferenceUnavailable as error:
            diagnosis.status = Diagnosis.Status.PENDING_MODEL
            diagnosis.error_message = str(error)
        except Exception:
            logger.exception("Falló la inferencia para el diagnóstico %s", diagnosis.pk)
            diagnosis.status = Diagnosis.Status.FAILED
            diagnosis.error_message = "No fue posible procesar la imagen."
        else:
            diagnosis.status = (
                Diagnosis.Status.NEEDS_REVIEW
                if result.get("model_is_smoke")
                else result["status"]
            )
            diagnosis.confidence = result["confidence"]
            diagnosis.top_k = result["top_k"]
            diagnosis.model_run = result["model_run"]
            diagnosis.model_is_smoke = result["model_is_smoke"]
            diagnosis.predicted_condition = Condition.objects.filter(
                unified_label=result["label"]
            ).first()
        diagnosis.save()
        payload = DiagnosisSerializer(diagnosis, context={"request": request}).data
        payload["mensaje"] = (
            "Diagnóstico pendiente: el modelo no está disponible."
            if diagnosis.status == Diagnosis.Status.PENDING_MODEL
            else "Imagen recibida para revisión."
            if diagnosis.status == Diagnosis.Status.NEEDS_REVIEW
            else "Diagnóstico creado correctamente."
        )
        return Response(
            payload,
            status=(
                status.HTTP_202_ACCEPTED
                if diagnosis.status == Diagnosis.Status.PENDING_MODEL
                else status.HTTP_201_CREATED
            ),
        )


class DiagnosisDetailView(generics.RetrieveAPIView):
    serializer_class = DiagnosisSerializer
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        queryset = Diagnosis.objects.select_related("plot", "predicted_condition")
        if self.request.user.role not in {"experto", "admin"}:
            queryset = queryset.filter(user=self.request.user)
        return queryset


class DiagnosisImageView(generics.RetrieveAPIView):
    permission_classes = (IsAuthenticated,)
    queryset = Diagnosis.objects.all()

    def get(self, request, *args, **kwargs):
        diagnosis = self.get_object()
        if request.user.role not in {"experto", "admin"} and diagnosis.user_id != request.user.id:
            return Response({"mensaje": "No tienes acceso a esta imagen."}, status=403)
        return FileResponse(
            diagnosis.image.open("rb"),
            content_type="image/jpeg",
            filename=diagnosis.image.name.rsplit("/", maxsplit=1)[-1],
        )


class FeedbackCreateView(generics.CreateAPIView):
    serializer_class = FeedbackSerializer
    permission_classes = (IsAuthenticated,)

    def get_diagnosis(self):
        queryset = Diagnosis.objects.all()
        if self.request.user.role not in {"experto", "admin"}:
            queryset = queryset.filter(user=self.request.user)
        return generics.get_object_or_404(queryset, pk=self.kwargs["pk"])

    def perform_create(self, serializer):
        serializer.save(diagnosis=self.get_diagnosis(), user=self.request.user)


class ExpertQueueView(generics.ListAPIView):
    serializer_class = DiagnosisSerializer
    permission_classes = (IsExpertOrAdmin,)

    def get_queryset(self):
        return Diagnosis.objects.select_related("plot", "predicted_condition").filter(
            status=Diagnosis.Status.NEEDS_REVIEW,
            validation_status=Diagnosis.ValidationStatus.UNREVIEWED,
        )


class ExpertReviewCreateView(generics.CreateAPIView):
    serializer_class = ExpertReviewSerializer
    permission_classes = (IsExpertOrAdmin,)

    def perform_create(self, serializer):
        diagnosis = serializer.validated_data["diagnosis"]
        review = serializer.save(expert=self.request.user)
        diagnosis.validation_status = (
            Diagnosis.ValidationStatus.CONFIRMED
            if diagnosis.predicted_condition_id == review.final_condition_id
            else Diagnosis.ValidationStatus.CORRECTED
        )
        diagnosis.save(update_fields=("validation_status",))
