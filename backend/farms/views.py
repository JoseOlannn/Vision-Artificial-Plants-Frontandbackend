from rest_framework import viewsets
from rest_framework.permissions import IsAuthenticated

from farms.models import Farm, Plot
from farms.serializers import FarmSerializer, PlotSerializer


class FarmViewSet(viewsets.ModelViewSet):
    serializer_class = FarmSerializer
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        queryset = Farm.objects.select_related("owner")
        if self.request.user.role != "admin":
            queryset = queryset.filter(owner=self.request.user)
        return queryset

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class PlotViewSet(viewsets.ModelViewSet):
    serializer_class = PlotSerializer
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        queryset = Plot.objects.select_related("farm", "crop")
        if self.request.user.role != "admin":
            queryset = queryset.filter(farm__owner=self.request.user)
        return queryset
