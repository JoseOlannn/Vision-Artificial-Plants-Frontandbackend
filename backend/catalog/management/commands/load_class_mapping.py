import json
import re
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from catalog.models import Condition, Crop


class Command(BaseCommand):
    help = "Carga o actualiza el catálogo a partir de class_mapping.json."

    def add_arguments(self, parser):
        parser.add_argument("path", nargs="?", type=Path)

    @transaction.atomic
    def handle(self, *args, **options):
        path = options["path"] or settings.BASE_DIR / "outputs" / "class_mapping.json"
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            labels = payload["idx_to_label"]
        except (OSError, json.JSONDecodeError, KeyError, TypeError) as error:
            raise CommandError(f"No se pudo leer el mapeo de clases {path}: {error}") from error

        for raw_index, label in labels.items():
            try:
                model_index = int(raw_index)
                crop_slug, condition_slug = label.split("__", maxsplit=1)
            except (ValueError, AttributeError) as error:
                raise CommandError(f"Etiqueta inválida en el mapeo: {label!r}") from error
            crop_name = re.sub(r"[_-]+", " ", crop_slug).title()
            crop, _ = Crop.objects.update_or_create(
                slug=crop_slug,
                defaults={"name_es": crop_name},
            )
            is_healthy = condition_slug == "healthy"
            Condition.objects.update_or_create(
                unified_label=label,
                defaults={
                    "crop": crop,
                    "condition": condition_slug,
                    "is_healthy": is_healthy,
                    "model_index": model_index,
                },
            )
        self.stdout.write(
            self.style.SUCCESS(f"Catálogo actualizado: {len(labels)} condiciones.")
        )
