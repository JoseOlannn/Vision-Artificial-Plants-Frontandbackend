from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from diagnoses.models import Diagnosis
from diagnoses.services.inference import evaluate_diagnosis, model_is_configured


class Command(BaseCommand):
    help = "Vuelve a procesar diagnósticos pendientes con el modelo configurado."

    def add_arguments(self, parser):
        parser.add_argument("--limit", type=int, default=100)

    def handle(self, *args, **options):
        limit = options["limit"]
        if limit < 1:
            raise CommandError("El límite debe ser mayor que cero.")
        if not model_is_configured():
            raise CommandError("Configura TensorFlow, model.keras y metadata.json antes de continuar.")

        pending = Diagnosis.objects.filter(status=Diagnosis.Status.PENDING_MODEL).order_by("pk")
        ids = list(pending.values_list("pk", flat=True)[:limit])
        processed = 0
        for diagnosis_id in ids:
            with transaction.atomic():
                diagnosis = pending.select_for_update().filter(pk=diagnosis_id).first()
                if diagnosis is None:
                    continue
                evaluate_diagnosis(diagnosis)
                if diagnosis.status == Diagnosis.Status.PENDING_MODEL:
                    raise CommandError("El modelo dejó de estar disponible. Puedes reintentar.")
                diagnosis.save()
                processed += 1
        self.stdout.write(self.style.SUCCESS(f"Análisis reprocesados: {processed}."))
