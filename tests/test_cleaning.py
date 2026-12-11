import pandas as pd

from cultivos_ml.cleaning import assert_no_leakage, build_clean_manifest


def make_row(
    image_id: str,
    split: str,
    *,
    dataset: str = "PlantDoc",
    label: str = "apple__healthy",
    leaf_id: str = "",
    md5: str = "",
    dhash: str = "",
    width: int = 128,
    height: int = 128,
    has_copy_suffix: bool = False,
) -> dict:
    return {
        "image_id": image_id,
        "dataset": dataset,
        "official_split": split,
        "unified_label": label,
        "leaf_id": leaf_id,
        "is_corrupt": False,
        "is_tiny": False,
        "width": width,
        "height": height,
        "has_copy_suffix": has_copy_suffix,
        "md5": md5,
        "dhash": dhash,
        "in_shared_classes": True,
    }


def test_splits_plantvillage_leaf_groups_and_keeps_groups_together() -> None:
    rows = [
        make_row("a-1", "train", dataset="PlantVillage", leaf_id="leaf-a", md5="a-1", dhash="a-1"),
        make_row("a-2", "train", dataset="PlantVillage", leaf_id="leaf-a", md5="a-2", dhash="a-2"),
        make_row("b-1", "train", dataset="PlantVillage", leaf_id="leaf-b", md5="b-1", dhash="b-1"),
        make_row("c-1", "test", dataset="PlantVillage", leaf_id="leaf-c", md5="c-1", dhash="c-1"),
    ]

    manifest, _ = build_clean_manifest(pd.DataFrame(rows), val_fraction=0.5)
    train_groups = manifest.loc[
        manifest["official_split"] == "train", ["leaf_id", "recommended_split"]
    ]

    assert train_groups.groupby("leaf_id")["recommended_split"].nunique().max() == 1
    assert set(train_groups["recommended_split"]) == {"train", "val"}
    assert_no_leakage(manifest)


def test_excludes_plantvillage_leaf_shared_with_official_test() -> None:
    rows = [
        make_row(
            "train-leak",
            "train",
            dataset="PlantVillage",
            leaf_id="same-leaf",
            md5="train-md5",
            dhash="train-dhash",
        ),
        make_row(
            "test-leaf",
            "test",
            dataset="PlantVillage",
            leaf_id="same-leaf",
            md5="test-md5",
            dhash="test-dhash",
        ),
    ]

    manifest, _ = build_clean_manifest(pd.DataFrame(rows))

    assert manifest.set_index("image_id").loc["train-leak", "exclude_reason"] == (
        "cross_split_leak_leaf_id"
    )
    assert manifest.set_index("image_id").loc["test-leaf", "keep_for_training"]
    assert_no_leakage(manifest)


def test_deduplicates_by_split_copy_suffix_and_resolution_priority() -> None:
    rows = [
        make_row("test-md5", "test", md5="shared-md5", dhash="test-md5-hash"),
        make_row("val-md5", "val", md5="shared-md5", dhash="val-md5-hash"),
        make_row("train-md5", "train", md5="shared-md5", dhash="train-md5-hash"),
        make_row("test-dhash", "test", md5="test-unique-md5", dhash="shared-dhash"),
        make_row("val-dhash", "val", md5="val-unique-md5", dhash="shared-dhash"),
        make_row("train-dhash", "train", md5="train-unique-md5", dhash="shared-dhash"),
        make_row(
            "copy-large",
            "train",
            md5="copy-md5",
            dhash="copy-dhash",
            width=512,
            height=512,
            has_copy_suffix=True,
        ),
        make_row(
            "regular-small",
            "train",
            md5="copy-md5",
            dhash="copy-dhash",
            width=64,
            height=64,
        ),
        make_row("small-image", "val", md5="resolution-md5", dhash="resolution-dhash"),
        make_row(
            "large-image",
            "val",
            md5="resolution-md5",
            dhash="resolution-dhash",
            width=256,
            height=256,
        ),
    ]

    manifest, _ = build_clean_manifest(pd.DataFrame(rows))
    indexed = manifest.set_index("image_id")

    assert indexed.loc["test-md5", "keep_for_training"]
    assert indexed.loc["val-md5", "exclude_reason"] == "cross_split_leak_md5"
    assert indexed.loc["train-md5", "exclude_reason"] == "cross_split_leak_md5"
    assert indexed.loc["test-dhash", "keep_for_training"]
    assert indexed.loc["val-dhash", "exclude_reason"] == "cross_split_leak_dhash"
    assert indexed.loc["train-dhash", "exclude_reason"] == "cross_split_leak_dhash"
    assert indexed.loc["regular-small", "keep_for_training"]
    assert indexed.loc["copy-large", "exclude_reason"] == "duplicate_md5"
    assert indexed.loc["large-image", "keep_for_training"]
    assert indexed.loc["small-image", "exclude_reason"] == "duplicate_md5"
    assert_no_leakage(manifest)
