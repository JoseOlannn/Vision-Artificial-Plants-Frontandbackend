import numpy as np
import pytest
import tensorflow as tf

from cultivos_ml.training.model import build_classifier


@pytest.mark.parametrize(
    ("backbone", "feature_channels"),
    [
        ("MobileNetV3Large", 960),
        ("EfficientNetB0", 1280),
    ],
)
def test_backbone_classifier_shapes(backbone: str, feature_channels: int) -> None:
    model, feature_extractor = build_classifier(
        backbone,
        num_classes=93,
        weights=None,
    )

    assert feature_extractor.output_shape[-1] == feature_channels
    assert model.input_shape == (None, 224, 224, 3)
    assert model.output_shape == (None, 93)
    logits = model(np.zeros((1, 224, 224, 3), dtype=np.float32), training=False)
    assert tuple(logits.shape) == (1, 93)
    assert logits.dtype == tf.float32
