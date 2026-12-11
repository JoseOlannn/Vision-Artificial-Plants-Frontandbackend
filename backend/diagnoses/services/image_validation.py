from dataclasses import dataclass
from io import BytesIO

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError


class ImageValidationError(ValueError):
    pass


@dataclass(frozen=True)
class ValidatedImage:
    name: str
    content: ContentFile


def validate_image(upload, *, max_upload_mb: int = 10, min_side: int = 64) -> ValidatedImage:
    if upload.size > max_upload_mb * 1024 * 1024:
        raise ImageValidationError(
            f"La imagen supera el límite de {max_upload_mb} MB."
        )
    raw = upload.read()
    try:
        with Image.open(BytesIO(raw)) as probe:
            image_format = probe.format
            width, height = probe.size
            if width * height > 32_000_000:
                raise ImageValidationError("La imagen supera el límite de 32 megapíxeles.")
            probe.verify()
        with Image.open(BytesIO(raw)) as source:
            if image_format not in {"JPEG", "PNG", "WEBP"}:
                raise ImageValidationError("Formato no compatible. Usa JPEG, PNG o WEBP.")
            image = ImageOps.exif_transpose(source).convert("RGB")
    except ImageValidationError:
        raise
    except (OSError, UnidentifiedImageError, ValueError, Image.DecompressionBombError) as error:
        raise ImageValidationError("No se pudo leer la imagen; verifica que el archivo sea válido.") from error
    if min(image.size) < min_side:
        raise ImageValidationError(
            f"La imagen debe medir al menos {min_side} píxeles por lado."
        )
    output = BytesIO()
    image.save(output, format="JPEG", quality=92, optimize=True)
    basename = upload.name.rsplit("/", maxsplit=1)[-1].rsplit("\\", maxsplit=1)[-1]
    return ValidatedImage(
        name=f"{basename.rsplit('.', maxsplit=1)[0] or 'imagen'}.jpg",
        content=ContentFile(output.getvalue()),
    )
