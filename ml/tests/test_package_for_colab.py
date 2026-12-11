from pathlib import Path
from runpy import run_path
from zipfile import ZipFile


def test_colab_package_contains_images_and_both_manifests(tmp_path: Path) -> None:
    processed_dir = tmp_path / "datasets_processed"
    image = processed_dir / "train" / "000_apple__healthy" / "sample.jpg"
    image.parent.mkdir(parents=True)
    image.write_bytes(b"jpeg")
    processed_manifest = tmp_path / "processed_manifest.csv"
    processed_manifest.write_text("image_id\nsample\n", encoding="utf-8")
    class_mapping = tmp_path / "class_mapping.json"
    class_mapping.write_text('{"num_classes": 1}\n', encoding="utf-8")
    output = tmp_path / "package.zip"
    create_package = run_path(
        str(Path(__file__).resolve().parents[1] / "scripts" / "package_for_colab.py")
    )["create_colab_package"]

    create_package(processed_dir, processed_manifest, class_mapping, output)

    with ZipFile(output) as archive:
        assert set(archive.namelist()) == {
            "datasets_processed/train/000_apple__healthy/sample.jpg",
            "outputs/processed_manifest.csv",
            "outputs/class_mapping.json",
        }
        assert archive.read("outputs/class_mapping.json") == class_mapping.read_bytes()
