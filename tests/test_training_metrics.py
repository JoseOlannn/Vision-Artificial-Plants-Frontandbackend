from pathlib import Path

import numpy as np
import pytest

from cultivos_ml.training.calibration import fit_temperature
from cultivos_ml.training.evaluate import evaluate_predictions


def test_temperature_grid_reduces_nll_for_separable_validation_logits() -> None:
    logits = np.array([[3.0, 0.0], [0.0, 3.0]])
    labels = np.array([0, 1])

    calibration = fit_temperature(logits, labels)

    assert calibration["temperature"] == 0.5
    assert calibration["nll_after"] < calibration["nll_before"]


def test_evaluation_reports_requested_subsets_and_writes_full_confusion_matrix(
    tmp_path: Path,
) -> None:
    y_true = np.array([0, 1, 1, 2, 4, 5])
    logits = np.array(
        [
            [5, 0, 0, 0, 0, 0],
            [5, 4, 0, 0, 0, 0],
            [0, 5, 0, 0, 0, 0],
            [0, 0, 5, 0, 0, 0],
            [0, 0, 0, 0.1, 0.1, 0],
            [5, 4, 3, 2, 1, 0],
        ],
        dtype=float,
    )
    datasets = np.array(
        [
            "PlantVillage",
            "PlantVillage",
            "PlantVillage",
            "PlantWild",
            "PlantDoc",
            "PlantDoc",
        ]
    )
    domains = np.array(["lab", "lab", "lab", "wild", "wild", "wild"])
    idx_to_label = {str(index): f"class_{index}" for index in range(6)}

    metrics = evaluate_predictions(
        y_true,
        logits,
        datasets=datasets,
        domains=domains,
        idx_to_label=idx_to_label,
        temperature=1.0,
        threshold=0.6,
        output_dir=tmp_path,
    )

    assert set(metrics["subsets"]) == {"all", "lab", "wild", "PlantWild", "PlantDoc"}
    assert metrics["subsets"]["all"]["n"] == 6
    assert metrics["subsets"]["all"]["accuracy"] == pytest.approx(0.5)
    assert metrics["subsets"]["all"]["top5_accuracy"] == pytest.approx(5 / 6)
    assert metrics["subsets"]["all"]["selective_coverage"] == pytest.approx(5 / 6)
    assert metrics["subsets"]["all"]["selective_accuracy"] == pytest.approx(3 / 5)
    assert metrics["subsets"]["lab"]["accuracy"] == pytest.approx(2 / 3)
    assert metrics["subsets"]["lab"]["macro_f1"] == pytest.approx(2 / 3)
    assert metrics["subsets"]["PlantWild"]["n"] == 1
    assert metrics["subsets"]["PlantWild"]["accuracy"] == 1.0
    assert metrics["subsets"]["PlantDoc"]["n"] == 2
    assert metrics["classification_report"]["class_4"]["support"] == 1
    assert metrics["classification_report"]["class_5"]["support"] == 1

    confusion = np.loadtxt(tmp_path / "confusion_matrix.csv", delimiter=",", skiprows=1, usecols=range(1, 7))
    assert confusion.shape == (6, 6)
