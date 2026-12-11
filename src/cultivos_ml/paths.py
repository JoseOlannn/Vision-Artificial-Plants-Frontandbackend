import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
CULTIVOS_DIR = Path(os.environ.get("CULTIVOS_DIR", REPO_ROOT)).expanduser().resolve()
DATASETS_DIR = Path(
    os.environ.get("CULTIVOS_DATASETS_DIR", CULTIVOS_DIR / "datasets")
).expanduser().resolve()
OUTPUTS_DIR = Path(
    os.environ.get("CULTIVOS_OUTPUTS_DIR", CULTIVOS_DIR / "outputs")
).expanduser().resolve()
PROCESSED_DIR = Path(
    os.environ.get("CULTIVOS_PROCESSED_DIR", CULTIVOS_DIR / "datasets_processed")
).expanduser().resolve()
MODELS_DIR = Path(
    os.environ.get("CULTIVOS_MODELS_DIR", CULTIVOS_DIR / "models")
).expanduser().resolve()
