import importlib
import runpy
import sys
from pathlib import Path

import pytest

from cultivos_ml import paths

build_metadata = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / "scripts" / "build_metadata.py")
)


def test_paths_respect_environment_overrides(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    root = tmp_path / "proyecto"
    datasets = tmp_path / "datos"
    outputs = tmp_path / "resultados"
    processed = tmp_path / "procesados"
    try:
        with monkeypatch.context() as env:
            env.setenv("CULTIVOS_DIR", str(root))
            env.setenv("CULTIVOS_DATASETS_DIR", str(datasets))
            env.setenv("CULTIVOS_OUTPUTS_DIR", str(outputs))
            env.setenv("CULTIVOS_PROCESSED_DIR", str(processed))
            importlib.reload(paths)

            assert paths.CULTIVOS_DIR == root
            assert paths.DATASETS_DIR == datasets
            assert paths.OUTPUTS_DIR == outputs
            assert paths.PROCESSED_DIR == processed
    finally:
        importlib.reload(paths)


def test_metadata_cli_passes_force_and_worker_options(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: dict[str, object] = {}
    metadata_main = build_metadata["main"]
    monkeypatch.setitem(
        metadata_main.__globals__,
        "build_master_metadata",
        lambda **kwargs: calls.update(kwargs),
    )
    monkeypatch.setattr(
        sys,
        "argv",
        ["build_metadata.py", "--force", "--workers", "5"],
    )

    metadata_main()

    assert calls == {"force_rebuild": True, "max_workers": 5}
