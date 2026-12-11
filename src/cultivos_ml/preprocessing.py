from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
from PIL import Image, ImageOps

from cultivos_ml.paths import DATASETS_DIR, PROCESSED_DIR

PROCESSED_COLUMNS = [
    "image_id",
    "dataset",
    "domain",
    "recommended_split",
    "unified_label",
    "label_idx",
    "sample_weight",
    "processed_rel_path",
]


def _resolve_source(rel_path: str, datasets_dir: Path) -> Path:
    relative_path = Path(rel_path)
    if relative_path.is_absolute() or ".." in relative_path.parts:
        raise ValueError(f"rel_path debe ser relativo: {rel_path}")
    return datasets_dir / relative_path


def _process_row(
    row: dict,
    datasets_dir: Path,
    processed_dir: Path,
) -> dict:
    image_id = str(row["image_id"])
    if Path(image_id).name != image_id:
        raise ValueError(f"image_id no puede incluir separadores de ruta: {image_id}")
    label_idx = int(row["label_idx"])
    if label_idx < 0:
        raise ValueError(f"label_idx inválido para {image_id}: {label_idx}")

    relative_output = Path(
        str(row["recommended_split"])
    ) / f"{label_idx:03d}_{row['unified_label']}" / f"{image_id}.jpg"
    output = processed_dir / relative_output
    if not output.exists():
        source = _resolve_source(str(row["rel_path"]), datasets_dir)
        output.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(source) as opened:
            image = ImageOps.exif_transpose(opened).convert("RGB")
            width, height = image.size
            scale = 256 / min(width, height)
            resized_size = (round(width * scale), round(height * scale))
            image = image.resize(resized_size, Image.Resampling.LANCZOS)
            left = (image.width - 256) // 2
            top = (image.height - 256) // 2
            image = image.crop((left, top, left + 256, top + 256))
            image.save(output, format="JPEG", quality=92)

    return {
        "image_id": image_id,
        "dataset": row["dataset"],
        "domain": row["domain"],
        "recommended_split": row["recommended_split"],
        "unified_label": row["unified_label"],
        "label_idx": label_idx,
        "sample_weight": float(row["sample_weight"]),
        "processed_rel_path": relative_output.as_posix(),
    }


def prepare_images(
    manifest: pd.DataFrame,
    *,
    datasets_dir: Path = DATASETS_DIR,
    processed_dir: Path = PROCESSED_DIR,
    workers: int = 16,
) -> pd.DataFrame:
    if workers < 1:
        raise ValueError("workers debe ser mayor que cero.")
    if not manifest["keep_for_training"].isin([True]).all():
        raise ValueError("El manifest de preprocesamiento solo debe incluir filas retenidas.")

    processed_dir.mkdir(parents=True, exist_ok=True)
    rows = manifest.to_dict("records")
    with ThreadPoolExecutor(max_workers=workers) as executor:
        processed = list(
            executor.map(
                lambda row: _process_row(row, datasets_dir, processed_dir),
                rows,
            )
        )
    return pd.DataFrame(processed, columns=PROCESSED_COLUMNS)
