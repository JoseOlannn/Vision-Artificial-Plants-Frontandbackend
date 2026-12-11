from rest_framework import serializers

from farms.models import Farm, Plot


class FarmSerializer(serializers.ModelSerializer):
    class Meta:
        model = Farm
        fields = ("id", "name", "location", "lat", "lon", "created_at")
        read_only_fields = ("id", "created_at")


class PlotSerializer(serializers.ModelSerializer):
    farm_name = serializers.CharField(source="farm.name", read_only=True)

    class Meta:
        model = Plot
        fields = (
            "id",
            "farm",
            "farm_name",
            "name",
            "crop",
            "area_ha",
            "lat",
            "lon",
            "created_at",
        )
        read_only_fields = ("id", "created_at")

    def validate_farm(self, farm):
        user = self.context["request"].user
        if user.role != "admin" and farm.owner_id != user.id:
            raise serializers.ValidationError("No tienes acceso a esta finca.")
        return farm
