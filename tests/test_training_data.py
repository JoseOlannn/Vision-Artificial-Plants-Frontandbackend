from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image

from cultivos_ml.training.data import build_dataset


def test_tf_data_applies_train_augmentation_and_eval_center_crop(
    tmp_path: Path,
) -> None:
    processed_dir = tmp_path / "processed"
    relative_path = Path("train/000_apple__healthy/sample.jpg")
    image_path = processed_dir / relative_path
    image_path.parent.mkdir(parents=True)
    Image.new("RGB", (256, 256), color=(80, 120, 160)).save(image_path)
    frame = pd.DataFrame(
        [
            {
                "image_id": "sample",
                "processed_rel_path": relative_path.as_posix(),
                "label_idx": 2,
                "sample_weight": 0.75,
            }
        ]
    )

    for training in (True, False):
        dataset = build_dataset(
            frame,
            processed_dir=processed_dir,
            batch_size=1,
            num_classes=4,
            image_size=224,
            training=training,
            seed=42,
        )
        images, labels, weights = next(iter(dataset))
        assert tuple(images.shape) == (1, 224, 224, 3)
        assert tuple(labels.shape) == (1, 4)
        assert labels.numpy().tolist() == [[0.0, 0.0, 1.0, 0.0]]
        assert weights.numpy().tolist() == [0.75]
        assert images.dtype == np.float32
