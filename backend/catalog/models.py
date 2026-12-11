from django.core.validators import URLValidator
from django.db import models


class Crop(models.Model):
    slug = models.SlugField(max_length=80, unique=True)
    name_es = models.CharField(max_length=120)

    class Meta:
        ordering = ("name_es",)

    def __str__(self):
        return self.name_es


class Condition(models.Model):
    unified_label = models.CharField(max_length=160, unique=True)
    crop = models.ForeignKey(Crop, on_delete=models.CASCADE, related_name="conditions")
    condition = models.SlugField(max_length=100)
    is_healthy = models.BooleanField(default=False)
    name_es = models.CharField(max_length=180, blank=True)
    model_index = models.PositiveSmallIntegerField(unique=True)

    class Meta:
        ordering = ("model_index",)

    def __str__(self):
        return self.name_es or self.unified_label


class Recommendation(models.Model):
    condition = models.ForeignKey(Condition, on_delete=models.CASCADE, related_name="recommendations")
    title = models.CharField(max_length=150)
    guidance = models.TextField()
    source_title = models.CharField(max_length=180)
    source_url = models.URLField(max_length=500, validators=[URLValidator(schemes=["https", "http"])])
    active = models.BooleanField(default=False)

    class Meta:
        ordering = ("pk",)

    def __str__(self):
        return self.title
