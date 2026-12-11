from __future__ import annotations

import numpy as np


def probabilities_from_logits(
    logits: np.ndarray,
    temperature: float = 1.0,
) -> np.ndarray:
    if temperature <= 0:
        raise ValueError("La temperatura debe ser mayor que cero.")
    scaled = np.asarray(logits, dtype=np.float64) / temperature
    shifted = scaled - scaled.max(axis=1, keepdims=True)
    exp_values = np.exp(shifted)
    return exp_values / exp_values.sum(axis=1, keepdims=True)


def negative_log_likelihood(
    logits: np.ndarray,
    labels: np.ndarray,
    temperature: float,
) -> float:
    scaled = np.asarray(logits, dtype=np.float64) / temperature
    maximum = scaled.max(axis=1, keepdims=True)
    log_normalizer = maximum[:, 0] + np.log(
        np.exp(scaled - maximum).sum(axis=1)
    )
    selected = scaled[np.arange(len(labels)), np.asarray(labels, dtype=int)]
    return float(np.mean(log_normalizer - selected))


def fit_temperature(
    logits: np.ndarray,
    labels: np.ndarray,
) -> dict[str, float]:
    if len(logits) == 0:
        raise ValueError("Se requieren logits de validación para calibrar.")
    temperatures = np.round(np.arange(0.5, 3.001, 0.05), 2)
    losses = [
        negative_log_likelihood(logits, labels, float(temperature))
        for temperature in temperatures
    ]
    best_index = int(np.argmin(losses))
    temperature = float(temperatures[best_index])
    return {
        "temperature": temperature,
        "nll_before": negative_log_likelihood(logits, labels, 1.0),
        "nll_after": float(losses[best_index]),
    }
