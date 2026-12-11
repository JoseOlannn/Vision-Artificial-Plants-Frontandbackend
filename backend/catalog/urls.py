from django.urls import path

from catalog.views import ConditionListView, CropListView

urlpatterns = [
    path("crops", CropListView.as_view(), name="crops"),
    path("conditions", ConditionListView.as_view(), name="conditions"),
]
