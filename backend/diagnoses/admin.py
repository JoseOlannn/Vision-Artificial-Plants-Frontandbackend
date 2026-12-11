from django.contrib import admin

from diagnoses.models import Diagnosis, ExpertReview, Feedback

admin.site.register(Diagnosis)
admin.site.register(Feedback)
admin.site.register(ExpertReview)
