from __future__ import annotations

from pathlib import Path

import pandas as pd
import tensorflow as tf


def cap_per_class(
    frame: pd.DataFrame,
    limit: int | None,
    seed: int,
) -> pd.DataFrame:
    if limit is None:
        return frame.reset_index(drop=True)
    if limit < 1:
        raise ValueError("El límite por clase debe ser mayor que cero.")
    return (
        frame.sample(frac=1, random_state=seed)
        .groupby("label_idx", sort=True, group_keys=False)
        .head(limit)
        .sort_values(["label_idx", "image_id"])
        .reset_index(drop=True)
    )


def build_dataset(
    frame: pd.DataFrame,
    *,
    processed_dir: Path,
    batch_size: int,
    num_classes: int,
    image_size: int,
    training: bool,
    seed: int,
) -> tf.data.Dataset:
    if frame.empty:
        raise ValueError("No hay imágenes para construir el dataset.")
    if not 1 <= image_size <= 256:
        raise ValueError("image_size debe estar entre 1 y 256.")

    paths = [
        str(processed_dir / Path(relative_path))
        for relative_path in frame["processed_rel_path"].astype(str)
    ]
    labels = frame["label_idx"].astype("int32").to_numpy()
    weights = frame["sample_weight"].astype("float32").to_numpy()
    dataset = tf.data.Dataset.from_tensor_slices((paths, labels, weights))
    if training:
        dataset = dataset.shuffle(
            len(frame), seed=seed, reshuffle_each_iteration=True
        )

    augmentation = None
    if training:
        augmentation = tf.keras.Sequential(
            [
                tf.keras.layers.RandomCrop(image_size, image_size, seed=seed),
                tf.keras.layers.RandomFlip("horizontal", seed=seed + 1),
                tf.keras.layers.RandomRotation(0.08, seed=seed + 2),
                tf.keras.layers.RandomZoom(0.15, seed=seed + 3),
                tf.keras.layers.RandomContrast(0.2, seed=seed + 4),
                tf.keras.layers.RandomBrightness(
                    0.2, value_range=(0, 255), seed=seed + 5
                ),
            ],
            name="aumento_entrenamiento",
        )

    offset = (256 - image_size) // 2

    def decode_and_transform(
        path: tf.Tensor,
        label: tf.Tensor,
        weight: tf.Tensor,
    ) -> tuple[tf.Tensor, tf.Tensor, tf.Tensor]:
        image = tf.cast(
            tf.io.decode_jpeg(tf.io.read_file(path), channels=3),
            tf.float32,
        )
        image.set_shape((256, 256, 3))
        if augmentation is not None:
            image = augmentation(image, training=True)
        else:
            image = tf.image.crop_to_bounding_box(
                image, offset, offset, image_size, image_size
            )
        image.set_shape((image_size, image_size, 3))
        target = tf.one_hot(label, num_classes)
        return image, target, weight

    dataset = dataset.map(
        decode_and_transform,
        num_parallel_calls=tf.data.AUTOTUNE,
        deterministic=True,
    )
    return dataset.batch(batch_size).prefetch(tf.data.AUTOTUNE)
