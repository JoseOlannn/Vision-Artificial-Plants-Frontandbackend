from catalog.models import Condition
from django.conf import settings
from django.db import models
from farms.models import Plot


class Diagnosis(models.Model):
    class Status(models.TextChoices):
        PENDING_MODEL = "pending_model", "Modelo pendiente"
        COMPLETED = "completed", "Completado"
        NEEDS_REVIEW = "needs_review", "Requiere revisión"
        FAILED = "failed", "Fallido"

    class ValidationStatus(models.TextChoices):
        UNREVIEWED = "unreviewed", "Sin revisar"
        CONFIRMED = "confirmed", "Confirmado"
        CORRECTED = "corrected", "Corregido"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="diagnoses")
    plot = models.ForeignKey(Plot, on_delete=models.SET_NULL, null=True, blank=True)
    image = models.ImageField(upload_to="diagnoses/%Y/%m/%d/")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING_MODEL)
    predicted_condition = models.ForeignKey(
        Condition, on_delete=models.SET_NULL, null=True, blank=True
    )
    confidence = models.FloatField(null=True, blank=True)
    top_k = models.JSONField(default=list, blank=True)
    model_run = models.CharField(max_length=160, blank=True)
    model_is_smoke = models.BooleanField(default=False)
    error_message = models.CharField(max_length=240, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    validation_status = models.CharField(
        max_length=20,
        choices=ValidationStatus.choices,
        default=ValidationStatus.UNREVIEWED,
    )

    class Meta:
        ordering = ("-created_at",)

    def __str__(self):
        return f"Diagnóstico {self.pk} ({self.status})"


class Feedback(models.Model):
    diagnosis = models.ForeignKey(Diagnosis, on_delete=models.CASCADE, related_name="feedback")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    is_correct = models.BooleanField()
    comment = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = (
            models.UniqueConstraint(
                fields=("diagnosis", "user"), name="unique_diagnosis_feedback_per_user"
            ),
        )
        ordering = ("-created_at",)


class ExpertReview(models.Model):
    diagnosis = models.ForeignKey(Diagnosis, on_delete=models.CASCADE, related_name="expert_reviews")
    expert = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    final_condition = models.ForeignKey(Condition, on_delete=models.PROTECT)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-created_at",)
