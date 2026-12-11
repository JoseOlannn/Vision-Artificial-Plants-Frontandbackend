import argparse
import json
from pathlib import Path

import pandas as pd

from cultivos_ml.cleaning import assert_no_leakage, build_clean_manifest
from cultivos_ml.paths import OUTPUTS_DIR


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Limpia el catálogo maestro y asigna splits reproducibles."
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=OUTPUTS_DIR / "metadata_master.csv",
        help="Catálogo generado por build_metadata.py.",
    )
    parser.add_argument(
        "--manifest-output",
        type=Path,
        default=OUTPUTS_DIR / "dataset_clean_manifest.csv",
        help="Ruta de salida del manifest limpio.",
    )
    parser.add_argument(
        "--mapping-output",
        type=Path,
        default=OUTPUTS_DIR / "class_mapping.json",
        help="Ruta de salida del mapping de clases.",
    )
    parser.add_argument("--val-fraction", type=float, default=0.10)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    metadata = pd.read_csv(args.input, keep_default_na=False)
    manifest, mapping_payload = build_clean_manifest(
        metadata, val_fraction=args.val_fraction, seed=args.seed
    )
    assert_no_leakage(manifest)
    clean = manifest[manifest["keep_for_training"]]

    args.manifest_output.parent.mkdir(parents=True, exist_ok=True)
    args.mapping_output.parent.mkdir(parents=True, exist_ok=True)
    manifest.to_csv(args.manifest_output, index=False, encoding="utf-8")
    args.mapping_output.write_text(
        json.dumps(mapping_payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    excluded_count = len(manifest) - len(clean)
    print("[OK] Aserciones superadas: 0 fugas (leaf_id, MD5 y dHash verificados).")
    print(
        f"Conservadas: {len(clean):,} / {len(manifest):,} "
        f"({len(clean) / len(manifest) * 100:.2f}%) | "
        f"Excluidas: {excluded_count:,} "
        f"({excluded_count / len(manifest) * 100:.2f}%)"
    )
    print(f"Manifest guardado en : {args.manifest_output}")
    print(f"Mapping guardado en  : {args.mapping_output}")
    print("\nDistribución final limpia por dataset y recommended_split:")
    print(pd.crosstab(clean["dataset"], clean["recommended_split"], margins=True))


if __name__ == "__main__":
    main()
