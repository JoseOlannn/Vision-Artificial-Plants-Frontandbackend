from rest_framework import serializers

from catalog.models import Condition, Crop


class CropSerializer(serializers.ModelSerializer):
    class Meta:
        model = Crop
        fields = ("id", "slug", "name_es")


class ConditionSerializer(serializers.ModelSerializer):
    crop_slug = serializers.CharField(source="crop.slug", read_only=True)

    class Meta:
        model = Condition
        fields = (
            "id",
            "unified_label",
            "crop",
            "crop_slug",
            "condition",
            "is_healthy",
            "name_es",
            "model_index",
        )
