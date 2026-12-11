from django.contrib import admin

from catalog.models import Condition, Crop, Recommendation

admin.site.register(Crop)
admin.site.register(Condition)


@admin.register(Recommendation)
class RecommendationAdmin(admin.ModelAdmin):
    list_display = ("title", "condition", "source_title", "active")
    list_filter = ("active",)
    search_fields = ("title", "condition__unified_label")
