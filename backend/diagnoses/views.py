from accounts.permissions import IsExpertOrAdmin
from catalog.models import Recommendation
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.http import FileResponse, Http404
from rest_framework import generics, serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from diagnoses.models import Diagnosis, Feedback
from diagnoses.serializers import (
    DiagnosisSerializer,
    ExpertReviewSerializer,
    FeedbackSerializer,
)
from diagnoses.services.image_validation import ImageValidationError, validate_image
from diagnoses.services.inference import (
    evaluate_diagnosis,
    model_is_configured,
    model_is_loaded,
)
from farms.models import Plot


class HistoryQuery(serializers.Serializer):
    page = serializers.IntegerField(min_value=1, max_value=2_147_483_647, default=1)
    page_size = serializers.IntegerField(min_value=1, max_value=2_147_483_647, default=20)
    plot = serializers.IntegerField(min_value=1, max_value=9_223_372_036_854_775_807, required=False)
    status = serializers.ChoiceField(choices=Diagnosis.Status.choices, required=False)
    validation_status = serializers.ChoiceField(choices=Diagnosis.ValidationStatus.choices, required=False)
    crop = serializers.SlugField(max_length=120, required=False, allow_blank=True)
    search = serializers.CharField(max_length=160, required=False, allow_blank=True)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


class UploadOptions(serializers.Serializer):
    plot_id = serializers.IntegerField(
        min_value=1, max_value=9_223_372_036_854_775_807, required=False
    )


class HealthView(APIView):
    permission_classes = (AllowAny,)

    def get(self, request):
        return Response(
            {"status": "ok", "model_configured": model_is_configured(), "model_loaded": model_is_loaded()}
        )


class DiagnosisListCreateView(APIView):
    parser_classes = (MultiPartParser, FormParser)
    permission_classes = (IsAuthenticated,)

    def get_queryset(self, params):
        queryset = Diagnosis.objects.select_related("plot", "predicted_condition")
        user = self.request.user
        if user.role not in {"experto", "admin"}:
            queryset = queryset.filter(user=user)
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
        query = HistoryQuery(data=request.query_params)
        query.is_valid(raise_exception=True)
        params = query.validated_data
        queryset = self.get_queryset(params)
        page = params["page"]
        page_size = min(params["page_size"], 100)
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
        options = UploadOptions(data=request.data)
        options.is_valid(raise_exception=True)
        plot_id = options.validated_data.get("plot_id")
        if plot_id:
            plot = Plot.objects.select_related("farm").filter(pk=plot_id).first()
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

        diagnosis = Diagnosis(user=request.user, plot=plot)
        diagnosis.image.save(validated.name, validated.content, save=False)
        try:
            evaluate_diagnosis(diagnosis)
            diagnosis.save()
        except Exception:
            diagnosis.image.delete(save=False)
            raise
        payload = DiagnosisSerializer(diagnosis, context={"request": request}).data
        payload["mensaje"] = {
            Diagnosis.Status.PENDING_MODEL: "Imagen guardada. El modelo todavía no está disponible.",
            Diagnosis.Status.NEEDS_REVIEW: "Imagen recibida para revisión.",
            Diagnosis.Status.FAILED: "Imagen guardada. El procesamiento falló.",
            Diagnosis.Status.COMPLETED: "Análisis completado.",
        }[diagnosis.status]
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


class DiagnosisRecommendationsView(DiagnosisDetailView):
    def get(self, request, *args, **kwargs):
        diagnosis = self.get_object()
        if diagnosis.validation_status != Diagnosis.ValidationStatus.UNREVIEWED:
            condition_id = DiagnosisSerializer().get_final_condition(diagnosis)
        elif diagnosis.status == Diagnosis.Status.COMPLETED and not diagnosis.model_is_smoke:
            condition_id = diagnosis.predicted_condition_id
        else:
            return Response({"state": "pending_result", "items": []})

        recommendations = list(
            Recommendation.objects.filter(condition_id=condition_id, active=True).values(
                "id", "title", "guidance", "source_title", "source_url"
            )
        )
        return Response({"state": "available" if recommendations else "unavailable", "items": recommendations})


class DiagnosisImageView(generics.RetrieveAPIView):
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        queryset = Diagnosis.objects.all()
        if self.request.user.role not in {"experto", "admin"}:
            queryset = queryset.filter(user=self.request.user)
        return queryset

    def get(self, request, *args, **kwargs):
        diagnosis = self.get_object()
        if not diagnosis.image:
            raise Http404
        try:
            image = diagnosis.image.open("rb")
        except FileNotFoundError as error:
            raise Http404 from error
        return FileResponse(
            image,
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
        feedback, created = Feedback.objects.get_or_create(
            diagnosis=self.get_diagnosis(),
            user=self.request.user,
            defaults=serializer.validated_data,
        )
        if not created:
            raise ValidationError({"feedback": "Ya enviaste una opinión para este análisis."})
        serializer.instance = feedback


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

    @transaction.atomic
    def perform_create(self, serializer):
        diagnosis = Diagnosis.objects.select_for_update().get(
            pk=serializer.validated_data["diagnosis"].pk
        )
        if (
            diagnosis.status != Diagnosis.Status.NEEDS_REVIEW
            or diagnosis.validation_status != Diagnosis.ValidationStatus.UNREVIEWED
        ):
            raise ValidationError({"diagnosis": "El diagnóstico ya no está pendiente de revisión."})
        review = serializer.save(expert=self.request.user, diagnosis=diagnosis)
        diagnosis.validation_status = (
            Diagnosis.ValidationStatus.CONFIRMED
            if diagnosis.predicted_condition_id == review.final_condition_id
            else Diagnosis.ValidationStatus.CORRECTED
        )
        diagnosis.save(update_fields=("validation_status",))
