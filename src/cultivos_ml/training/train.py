from __future__ import annotations

import argparse
import hashlib
import json
import math
import time
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pandas as pd
import tensorflow as tf
import yaml

from cultivos_ml.paths import CULTIVOS_DIR, PROCESSED_DIR
from cultivos_ml.training.calibration import fit_temperature
from cultivos_ml.training.data import build_dataset, cap_per_class
from cultivos_ml.training.evaluate import evaluate_predictions
from cultivos_ml.training.model import build_classifier


class EpochTimer(tf.keras.callbacks.Callback):
    def __init__(self, stage: str) -> None:
        super().__init__()
        self.stage = stage
        self.started_at = 0.0

    def on_epoch_begin(self, epoch: int, logs: dict | None = None) -> None:
        self.started_at = time.perf_counter()

    def on_epoch_end(self, epoch: int, logs: dict | None = None) -> None:
        elapsed = time.perf_counter() - self.started_at
        if logs is not None:
            logs["epoch_seconds"] = round(elapsed, 3)
        print(f"{self.stage} — época {epoch + 1}: {elapsed:.2f} s", flush=True)


def resolve_path(path: str | Path | None, default: Path) -> Path:
    if path is None:
        return default
    candidate = Path(path).expanduser()
    return candidate if candidate.is_absolute() else CULTIVOS_DIR / candidate


def _configure_runtime(mixed_precision_gpu_only: bool) -> list[str]:
    devices = tf.config.list_physical_devices("GPU")
    for device in devices:
        try:
            tf.config.experimental.set_memory_growth(device, True)
        except RuntimeError:
            pass
    policy = (
        "mixed_float16"
        if devices and mixed_precision_gpu_only
        else "float32"
    )
    tf.keras.mixed_precision.set_global_policy(policy)
    print(f"Dispositivos GPU: {[device.name for device in devices] or 'ninguno'}")
    print(f"Política de precisión: {policy}")
    return [device.name for device in devices]


def _load_idx_to_label(frame: pd.DataFrame) -> dict[str, str]:
    unique_labels = frame[["label_idx", "unified_label"]].drop_duplicates()
    if unique_labels.groupby("label_idx")["unified_label"].nunique().max() != 1:
        raise ValueError("Un label_idx corresponde a varias etiquetas.")
    if unique_labels.groupby("unified_label")["label_idx"].nunique().max() != 1:
        raise ValueError("Una etiqueta corresponde a varios label_idx.")
    ordered = unique_labels.sort_values("label_idx")
    idx_to_label = {
        str(int(row.label_idx)): str(row.unified_label)
        for row in ordered.itertuples(index=False)
    }
    if list(map(int, idx_to_label)) != list(range(len(idx_to_label))):
        raise ValueError("Los índices de clase deben ser consecutivos desde cero.")
    return idx_to_label


def _compile_model(
    model: tf.keras.Model,
    learning_rate: float | tf.keras.optimizers.schedules.LearningRateSchedule,
    label_smoothing: float,
) -> None:
    model.compile(
        optimizer=tf.keras.optimizers.Adam(learning_rate=learning_rate),
        loss=tf.keras.losses.CategoricalCrossentropy(
            from_logits=True,
            label_smoothing=label_smoothing,
        ),
        metrics=[tf.keras.metrics.CategoricalAccuracy(name="accuracy")],
    )


def _callbacks(
    checkpoint: Path,
    history_path: Path,
    *,
    stage: str,
    append_history: bool,
) -> list[tf.keras.callbacks.Callback]:
    return [
        EpochTimer(stage),
        tf.keras.callbacks.ModelCheckpoint(
            filepath=checkpoint,
            monitor="val_loss",
            mode="min",
            save_best_only=True,
            save_weights_only=True,
        ),
        tf.keras.callbacks.EarlyStopping(
            monitor="val_loss",
            mode="min",
            patience=3,
            restore_best_weights=True,
        ),
        tf.keras.callbacks.CSVLogger(
            str(history_path),
            append=append_history,
        ),
    ]


def _collect_logits(
    model: tf.keras.Model,
    frame: pd.DataFrame,
    *,
    processed_dir: Path,
    batch_size: int,
    image_size: int,
) -> np.ndarray:
    paths = [
        str(processed_dir / Path(path))
        for path in frame["processed_rel_path"].astype(str)
    ]
    dataset = tf.data.Dataset.from_tensor_slices(paths)
    offset = (256 - image_size) // 2

    def decode(path: tf.Tensor) -> tf.Tensor:
        image = tf.cast(
            tf.io.decode_jpeg(tf.io.read_file(path), channels=3),
            tf.float32,
        )
        image.set_shape((256, 256, 3))
        image = tf.image.crop_to_bounding_box(
            image, offset, offset, image_size, image_size
        )
        image.set_shape((image_size, image_size, 3))
        return image

    dataset = dataset.map(
        decode,
        num_parallel_calls=tf.data.AUTOTUNE,
        deterministic=True,
    ).batch(batch_size).prefetch(tf.data.AUTOTUNE)
    return np.asarray(model.predict(dataset, verbose=0))


def _read_config(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as file:
        config = yaml.safe_load(file)
    if not isinstance(config, dict):
        raise TypeError(f"Configuración YAML inválida: {path}")
    return config


def _run(args: argparse.Namespace) -> Path:
    config = _read_config(args.config)
    model_config = config["model"]
    training_config = config["training"]
    data_config = config["data"]
    seed = int(config.get("seed", 42))
    tf.keras.utils.set_random_seed(seed)
    _configure_runtime(bool(training_config.get("mixed_precision_gpu_only", True)))

    manifest_path = resolve_path(
        data_config.get("processed_manifest"),
        CULTIVOS_DIR / "outputs" / "processed_manifest.csv",
    )
    processed_dir = resolve_path(data_config.get("processed_dir"), PROCESSED_DIR)
    if not manifest_path.is_file():
        raise FileNotFoundError(f"No existe el manifest procesado: {manifest_path}")
    manifest = pd.read_csv(manifest_path, keep_default_na=False)
    idx_to_label = _load_idx_to_label(manifest)
    num_classes = len(idx_to_label)

    train_limit = data_config.get("max_images_per_class_train")
    if args.max_images_per_class is not None:
        train_limit = args.max_images_per_class
    eval_limit = data_config.get("max_images_per_class_eval")
    train_frame = cap_per_class(
        manifest[manifest["recommended_split"] == "train"],
        train_limit,
        seed,
    )
    val_frame = cap_per_class(
        manifest[manifest["recommended_split"] == "val"],
        eval_limit,
        seed + 1,
    )
    test_frame = cap_per_class(
        manifest[manifest["recommended_split"] == "test"],
        eval_limit,
        seed + 2,
    )
    if val_frame.empty or test_frame.empty:
        raise ValueError("El manifest requiere filas en los splits val y test.")

    epochs_head = (
        int(args.epochs_head)
        if args.epochs_head is not None
        else int(training_config["epochs_head"])
    )
    epochs_finetune = (
        int(args.epochs_finetune)
        if args.epochs_finetune is not None
        else int(training_config["epochs_finetune"])
    )
    if epochs_head < 1 or epochs_finetune < 1:
        raise ValueError("epochs_head y epochs_finetune deben ser mayores que cero.")

    is_smoke = any(
        (
            train_limit is not None,
            eval_limit is not None,
            args.epochs_head is not None,
            args.epochs_finetune is not None,
        )
    )
    run_name = args.run_name or config["run_name"]
    if Path(run_name).name != run_name:
        raise ValueError("run_name debe ser un nombre de directorio, no una ruta.")
    output_root = resolve_path(config.get("output_dir"), CULTIVOS_DIR / "models")
    run_dir = output_root / run_name
    if run_dir.exists() and any(run_dir.iterdir()):
        raise FileExistsError(f"El directorio de salida ya existe y no está vacío: {run_dir}")
    run_dir.mkdir(parents=True, exist_ok=True)
    print(
        f"Imágenes: train={len(train_frame):,}, val={len(val_frame):,}, "
        f"test={len(test_frame):,}; clases={num_classes}; is_smoke={is_smoke}"
    )

    image_size = int(model_config["image_size"])
    batch_size = int(training_config["batch_size"])
    train_dataset = build_dataset(
        train_frame,
        processed_dir=processed_dir,
        batch_size=batch_size,
        num_classes=num_classes,
        image_size=image_size,
        training=True,
        seed=seed,
    )
    val_dataset = build_dataset(
        val_frame,
        processed_dir=processed_dir,
        batch_size=batch_size,
        num_classes=num_classes,
        image_size=image_size,
        training=False,
        seed=seed + 1,
    )

    model, feature_extractor = build_classifier(
        model_config["backbone"],
        num_classes,
        image_size=image_size,
        dropout=float(model_config["dropout"]),
        weights=model_config.get("weights", "imagenet"),
    )
    label_smoothing = float(training_config["label_smoothing"])
    history_path = run_dir / "history.csv"
    head_checkpoint = run_dir / "head_best.weights.h5"
    _compile_model(
        model,
        float(training_config["lr_head"]),
        label_smoothing,
    )
    head_history = model.fit(
        train_dataset,
        validation_data=val_dataset,
        epochs=epochs_head,
        callbacks=_callbacks(
            head_checkpoint,
            history_path,
            stage="Cabeza",
            append_history=False,
        ),
        shuffle=False,
        verbose=2,
    )
    head_best_loss = min(head_history.history["val_loss"])
    model.load_weights(head_checkpoint)

    fraction = float(model_config["finetune_unfreeze_fraction"])
    feature_extractor.trainable = True
    unfreeze_count = max(1, round(len(feature_extractor.layers) * fraction))
    unfreeze_from = len(feature_extractor.layers) - unfreeze_count
    for index, layer in enumerate(feature_extractor.layers):
        layer.trainable = (
            index >= unfreeze_from
            and not isinstance(layer, tf.keras.layers.BatchNormalization)
        )

    steps_per_epoch = math.ceil(len(train_frame) / batch_size)
    schedule = tf.keras.optimizers.schedules.CosineDecay(
        initial_learning_rate=float(training_config["lr_finetune"]),
        decay_steps=max(1, steps_per_epoch * epochs_finetune),
    )
    _compile_model(model, schedule, label_smoothing)
    fine_checkpoint = run_dir / "finetune_best.weights.h5"
    first_finetune_epoch = int(head_history.epoch[-1]) + 1
    finetune_history = model.fit(
        train_dataset,
        validation_data=val_dataset,
        initial_epoch=first_finetune_epoch,
        epochs=first_finetune_epoch + epochs_finetune,
        callbacks=_callbacks(
            fine_checkpoint,
            history_path,
            stage="Ajuste fino",
            append_history=True,
        ),
        shuffle=False,
        verbose=2,
    )
    fine_best_loss = min(finetune_history.history["val_loss"])
    best_checkpoint = (
        fine_checkpoint if fine_best_loss < head_best_loss else head_checkpoint
    )
    model.load_weights(best_checkpoint)

    val_logits = _collect_logits(
        model,
        val_frame,
        processed_dir=processed_dir,
        batch_size=batch_size,
        image_size=image_size,
    )
    calibration = fit_temperature(
        val_logits,
        val_frame["label_idx"].astype(int).to_numpy(),
    )
    test_logits = _collect_logits(
        model,
        test_frame,
        processed_dir=processed_dir,
        batch_size=batch_size,
        image_size=image_size,
    )
    threshold = float(data_config.get("confidence_threshold", 0.60))
    metrics = evaluate_predictions(
        test_frame["label_idx"].astype(int).to_numpy(),
        test_logits,
        datasets=test_frame["dataset"].astype(str).to_numpy(),
        domains=test_frame["domain"].astype(str).to_numpy(),
        idx_to_label=idx_to_label,
        temperature=calibration["temperature"],
        threshold=threshold,
        output_dir=run_dir,
    )
    metrics["calibration"] = calibration
    metrics["is_smoke"] = is_smoke
    (run_dir / "metrics.json").write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    model.save(run_dir / "model.keras")
    metadata = {
        "run_name": run_name,
        "backbone": model_config["backbone"],
        "img_size": image_size,
        "num_classes": num_classes,
        "idx_to_label": idx_to_label,
        "temperature": calibration["temperature"],
        "threshold": threshold,
        "trained_at": datetime.now(UTC).isoformat(),
        "dataset_manifest_md5": hashlib.md5(manifest_path.read_bytes()).hexdigest(),
        "metrics_summary": metrics["subsets"]["all"],
        "is_smoke": is_smoke,
    }
    (run_dir / "metadata.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    try:
        converter = tf.lite.TFLiteConverter.from_keras_model(model)
        tflite_model = converter.convert()
        (run_dir / "model.tflite").write_bytes(tflite_model)
    except Exception as error:  # noqa: BLE001
        message = f"{type(error).__name__}: {error}"
        print(f"[AVISO] No se pudo exportar TFLite: {message}", flush=True)
        (run_dir / "tflite_export_error.txt").write_text(
            message + "\n",
            encoding="utf-8",
        )

    print(f"Modelo exportado: {run_dir}")
    print(f"Temperatura de validación: {calibration['temperature']:.2f}")
    print(f"Métricas de test: {metrics['subsets']['all']}")
    return run_dir


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Entrena un clasificador de imágenes con Keras."
    )
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--max-images-per-class", type=int)
    parser.add_argument("--epochs-head", type=int)
    parser.add_argument("--epochs-finetune", type=int)
    parser.add_argument("--run-name")
    args = parser.parse_args()
    args.config = args.config.expanduser()
    if not args.config.is_absolute():
        args.config = CULTIVOS_DIR / args.config
    _run(args)


if __name__ == "__main__":
    main()
