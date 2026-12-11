from rest_framework import generics

from catalog.models import Condition, Crop
from catalog.serializers import ConditionSerializer, CropSerializer


class CropListView(generics.ListAPIView):
    queryset = Crop.objects.all()
    serializer_class = CropSerializer


class ConditionListView(generics.ListAPIView):
    serializer_class = ConditionSerializer

    def get_queryset(self):
        queryset = Condition.objects.select_related("crop").all()
        crop = self.request.query_params.get("crop")
        if crop:
            queryset = queryset.filter(crop__slug=crop)
        return queryset
