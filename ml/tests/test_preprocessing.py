from pathlib import Path

import pandas as pd
import pytest
from PIL import Image

from cultivos_ml.preprocessing import PROCESSED_COLUMNS, prepare_images


@pytest.mark.parametrize(
    ("mode", "suffix", "color"),
    [
        ("RGBA", ".png", (10, 20, 30, 255)),
        ("CMYK", ".jpg", (20, 40, 60, 0)),
        ("L", ".png", 127),
    ],
)
def test_prepares_non_rgb_images_as_256px_jpeg(
    mode: str,
    suffix: str,
    color: tuple[int, ...] | int,
    tmp_path: Path,
) -> None:
    datasets_dir = tmp_path / "datasets"
    relative_source = Path("PlantDoc/train/apple") / f"{mode.lower()}{suffix}"
    source = datasets_dir / relative_source
    source.parent.mkdir(parents=True)
    Image.new(mode, (320, 180), color=color).save(source)
    processed_dir = tmp_path / "processed"
    manifest = pd.DataFrame(
        [
            {
                "image_id": mode.lower(),
                "dataset": "PlantDoc",
                "domain": "wild",
                "recommended_split": "train",
                "unified_label": "apple__healthy",
                "label_idx": 7,
                "sample_weight": 0.75,
                "keep_for_training": True,
                "rel_path": relative_source.as_posix(),
                "abs_path": r"C:\not-used\image.jpg",
            }
        ]
    )

    result = prepare_images(
        manifest,
        datasets_dir=datasets_dir,
        processed_dir=processed_dir,
        workers=2,
    )
    output = processed_dir / "train" / "007_apple__healthy" / f"{mode.lower()}.jpg"

    assert result.columns.tolist() == PROCESSED_COLUMNS
    assert result.loc[0, "processed_rel_path"] == (
        f"train/007_apple__healthy/{mode.lower()}.jpg"
    )
    with Image.open(output) as image:
        assert image.size == (256, 256)
        assert image.mode == "RGB"
        assert image.format == "JPEG"

    modified_at = output.stat().st_mtime_ns
    prepare_images(
        manifest,
        datasets_dir=datasets_dir,
        processed_dir=processed_dir,
        workers=2,
    )
    assert output.stat().st_mtime_ns == modified_at


def test_resolves_plantdoc_through_dataset_symlink(tmp_path: Path) -> None:
    source_root = tmp_path / "plantdoc-source"
    relative_source = Path("train/apple/leaf.png")
    source = source_root / relative_source
    source.parent.mkdir(parents=True)
    Image.new("RGB", (96, 96), color="green").save(source)
    datasets_dir = tmp_path / "datasets"
    datasets_dir.mkdir()
    try:
        (datasets_dir / "PlantDoc").symlink_to(source_root, target_is_directory=True)
    except OSError as error:
        if getattr(error, "winerror", None) == 1314:
            pytest.skip("Windows requiere permiso para crear enlaces simbólicos.")
        raise
    manifest = pd.DataFrame(
        [
            {
                "image_id": "symlink-image",
                "dataset": "PlantDoc",
                "domain": "wild",
                "recommended_split": "train",
                "unified_label": "apple__healthy",
                "label_idx": 7,
                "sample_weight": 1.0,
                "keep_for_training": True,
                "rel_path": f"PlantDoc/{relative_source.as_posix()}",
            }
        ]
    )

    processed = prepare_images(
        manifest,
        datasets_dir=datasets_dir,
        processed_dir=tmp_path / "processed",
        workers=1,
    )

    assert len(processed) == 1
