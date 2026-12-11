from django.urls import reverse
from rest_framework import serializers

from diagnoses.models import Diagnosis, ExpertReview, Feedback

DISCLAIMER = "Herramienta de apoyo: no sustituye el diagnóstico de un ingeniero agrónomo."


class DiagnosisSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()
    predicted_label = serializers.CharField(
        source="predicted_condition.unified_label", read_only=True, allow_null=True
    )
    final_condition = serializers.SerializerMethodField()
    plot_name = serializers.CharField(source="plot.name", read_only=True, allow_null=True)
    disclaimer = serializers.SerializerMethodField()

    class Meta:
        model = Diagnosis
        fields = (
            "id",
            "plot",
            "plot_name",
            "image",
            "status",
            "predicted_condition",
            "predicted_label",
            "final_condition",
            "confidence",
            "top_k",
            "model_run",
            "model_is_smoke",
            "error_message",
            "created_at",
            "validation_status",
            "disclaimer",
        )
        read_only_fields = fields

    def get_disclaimer(self, obj):
        return DISCLAIMER

    def get_image(self, obj):
        if not obj.image:
            return None
        url = reverse("diagnosis-image", kwargs={"pk": obj.pk})
        request = self.context.get("request")
        return request.build_absolute_uri(url) if request else url

    def get_final_condition(self, obj):
        return (
            obj.expert_reviews.order_by("-created_at", "-pk")
            .values_list("final_condition_id", flat=True)
            .first()
        )


class FeedbackSerializer(serializers.ModelSerializer):
    class Meta:
        model = Feedback
        fields = ("id", "is_correct", "comment", "created_at")
        read_only_fields = ("id", "created_at")


class ExpertReviewSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpertReview
        fields = ("id", "diagnosis", "final_condition", "notes", "created_at")
        read_only_fields = ("id", "created_at")

    def validate_diagnosis(self, diagnosis):
        if diagnosis.status != Diagnosis.Status.NEEDS_REVIEW:
            raise serializers.ValidationError("El diagnóstico no está pendiente de revisión.")
        return diagnosis
