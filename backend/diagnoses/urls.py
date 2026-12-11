from django.urls import path

from diagnoses.views import (
    DiagnosisDetailView,
    DiagnosisImageView,
    DiagnosisListCreateView,
    ExpertQueueView,
    ExpertReviewCreateView,
    FeedbackCreateView,
)

urlpatterns = [
    path("diagnoses", DiagnosisListCreateView.as_view(), name="diagnoses"),
    path("diagnoses/<int:pk>", DiagnosisDetailView.as_view(), name="diagnosis-detail"),
    path("diagnoses/<int:pk>/image", DiagnosisImageView.as_view(), name="diagnosis-image"),
    path("diagnoses/<int:pk>/feedback", FeedbackCreateView.as_view(), name="diagnosis-feedback"),
    path("expert/queue", ExpertQueueView.as_view(), name="expert-queue"),
    path("expert/reviews", ExpertReviewCreateView.as_view(), name="expert-reviews"),
]
