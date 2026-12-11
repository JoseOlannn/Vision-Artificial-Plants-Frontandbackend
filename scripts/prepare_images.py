import argparse
from pathlib import Path

import pandas as pd

from cultivos_ml.paths import OUTPUTS_DIR, PROCESSED_DIR
from cultivos_ml.preprocessing import prepare_images


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Prepara imágenes RGB de 256×256 para entrenamiento y evaluación."
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        default=OUTPUTS_DIR / "dataset_clean_manifest.csv",
        help="Manifest resultante de build_clean_manifest.py.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=OUTPUTS_DIR / "processed_manifest.csv",
        help="Ruta del manifest de imágenes procesadas.",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=16,
        help="Número de hilos para procesar imágenes.",
    )
    args = parser.parse_args()

    manifest = pd.read_csv(args.manifest, keep_default_na=False)
    retained = manifest[manifest["keep_for_training"]].copy()
    processed = prepare_images(retained, workers=args.workers)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    processed.to_csv(args.output, index=False, encoding="utf-8")
    print(f"Imágenes listas: {len(processed):,}")
    print(f"Directorio procesado: {PROCESSED_DIR}")
    print(f"Manifest procesado: {args.output}")


if __name__ == "__main__":
    main()
