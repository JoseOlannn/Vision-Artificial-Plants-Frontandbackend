from __future__ import annotations

import tensorflow as tf


def build_classifier(
    backbone: str,
    num_classes: int,
    *,
    image_size: int = 224,
    dropout: float = 0.3,
    weights: str | None = "imagenet",
) -> tuple[tf.keras.Model, tf.keras.Model]:
    input_shape = (image_size, image_size, 3)
    if backbone == "MobileNetV3Large":
        feature_extractor = tf.keras.applications.MobileNetV3Large(
            input_shape=input_shape,
            include_top=False,
            weights=weights,
            include_preprocessing=True,
        )
    elif backbone == "EfficientNetB0":
        feature_extractor = tf.keras.applications.EfficientNetB0(
            input_shape=input_shape,
            include_top=False,
            weights=weights,
        )
    else:
        raise ValueError(f"Backbone no admitido: {backbone}")

    feature_extractor.trainable = False
    inputs = tf.keras.Input(shape=input_shape, name="image")
    features = feature_extractor(inputs, training=False)
    features = tf.keras.layers.GlobalAveragePooling2D(name="global_average_pooling")(
        features
    )
    features = tf.keras.layers.Dropout(dropout, name="classifier_dropout")(features)
    logits = tf.keras.layers.Dense(
        num_classes,
        dtype="float32",
        name="logits",
    )(features)
    model = tf.keras.Model(inputs=inputs, outputs=logits, name="cultivos_classifier")
    return model, feature_extractor
