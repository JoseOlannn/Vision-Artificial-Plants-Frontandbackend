import argparse
from pathlib import Path
from zipfile import ZIP_STORED, ZipFile

from cultivos_ml.paths import OUTPUTS_DIR, PROCESSED_DIR


def create_colab_package(
    processed_dir: Path,
    processed_manifest: Path,
    class_mapping: Path,
    output_path: Path,
) -> Path:
    required_paths = (processed_dir, processed_manifest, class_mapping)
    missing = [path for path in required_paths if not path.exists()]
    if missing:
        raise FileNotFoundError(
            "Faltan archivos para el paquete de Colab: "
            + ", ".join(str(path) for path in missing)
        )
    files = sorted(path for path in processed_dir.rglob("*") if path.is_file())
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(output_path, "w", compression=ZIP_STORED) as archive:
        for path in files:
            relative = Path("datasets_processed") / path.relative_to(processed_dir)
            archive.write(path, relative.as_posix())
        archive.write(processed_manifest, "outputs/processed_manifest.csv")
        archive.write(class_mapping, "outputs/class_mapping.json")
    return output_path


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Empaqueta imágenes procesadas y manifests para Google Colab."
    )
    parser.add_argument("--processed-dir", type=Path, default=PROCESSED_DIR)
    parser.add_argument(
        "--processed-manifest",
        type=Path,
        default=OUTPUTS_DIR / "processed_manifest.csv",
    )
    parser.add_argument(
        "--class-mapping",
        type=Path,
        default=OUTPUTS_DIR / "class_mapping.json",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=OUTPUTS_DIR / "datasets_processed.zip",
    )
    args = parser.parse_args()
    output = create_colab_package(
        args.processed_dir,
        args.processed_manifest,
        args.class_mapping,
        args.output,
    )
    print(f"Paquete creado: {output} ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
