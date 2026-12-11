from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
)

from cultivos_ml.training.calibration import probabilities_from_logits

SUBSETS = ("all", "lab", "wild", "PlantWild", "PlantDoc")


def evaluate_predictions(
    y_true: np.ndarray,
    logits: np.ndarray,
    *,
    datasets: np.ndarray,
    domains: np.ndarray,
    idx_to_label: dict[str, str],
    temperature: float,
    threshold: float = 0.60,
    output_dir: Path | None = None,
) -> dict:
    y_true = np.asarray(y_true, dtype=int)
    logits = np.asarray(logits)
    datasets = np.asarray(datasets)
    domains = np.asarray(domains)
    probabilities = probabilities_from_logits(logits, temperature)
    predictions = probabilities.argmax(axis=1)
    top_k = min(5, probabilities.shape[1])
    top_indices = np.argsort(probabilities, axis=1)[:, -top_k:]
    maximum_probability = probabilities.max(axis=1)

    masks = {
        "all": np.ones(len(y_true), dtype=bool),
        "lab": domains == "lab",
        "wild": domains == "wild",
        "PlantWild": datasets == "PlantWild",
        "PlantDoc": datasets == "PlantDoc",
    }
    subset_metrics = {}
    for name in SUBSETS:
        mask = masks[name]
        actual = y_true[mask]
        predicted = predictions[mask]
        if len(actual) == 0:
            subset_metrics[name] = {
                "n": 0,
                "accuracy": None,
                "macro_f1": None,
                "top5_accuracy": None,
                "selective_coverage": 0.0,
                "selective_accuracy": None,
            }
            continue
        labels = sorted(np.unique(actual).tolist())
        selected = maximum_probability[mask] >= threshold
        subset_metrics[name] = {
            "n": len(actual),
            "accuracy": float(np.mean(predicted == actual)),
            "macro_f1": float(
                f1_score(
                    actual,
                    predicted,
                    average="macro",
                    labels=labels,
                    zero_division=0,
                )
            ),
            "top5_accuracy": float(
                np.any(top_indices[mask] == actual[:, None], axis=1).mean()
            ),
            "selective_coverage": float(selected.mean()),
            "selective_accuracy": (
                float(accuracy_score(actual[selected], predicted[selected]))
                if selected.any()
                else None
            ),
        }

    ordered_indices = list(range(len(idx_to_label)))
    ordered_labels = [idx_to_label[str(index)] for index in ordered_indices]
    report = classification_report(
        y_true,
        predictions,
        labels=ordered_indices,
        target_names=ordered_labels,
        output_dict=True,
        zero_division=0,
    )
    metrics = {
        "threshold": float(threshold),
        "temperature": float(temperature),
        "subsets": subset_metrics,
        "classification_report": report,
    }
    if output_dir is not None:
        output_dir.mkdir(parents=True, exist_ok=True)
        matrix = confusion_matrix(y_true, predictions, labels=ordered_indices)
        matrix_frame = pd.DataFrame(
            matrix,
            index=ordered_labels,
            columns=ordered_labels,
        )
        matrix_frame.to_csv(output_dir / "confusion_matrix.csv", index_label="true_label")
    return metrics
