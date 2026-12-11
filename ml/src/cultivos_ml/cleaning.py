from __future__ import annotations

import numpy as np
import pandas as pd


def assert_no_leakage(manifest: pd.DataFrame) -> None:
    clean = manifest[manifest["keep_for_training"]]
    assert (~clean["is_corrupt"]).all(), "Hay imágenes corruptas en clean!"
    assert (~clean["is_tiny"]).all(), "Hay imágenes <64px en clean!"

    pv_clean = clean[(clean["dataset"] == "PlantVillage") & (clean["leaf_id"] != "")]
    train_leaves = set(
        pv_clean.loc[pv_clean["recommended_split"] == "train", "leaf_id"]
    )
    val_leaves = set(pv_clean.loc[pv_clean["recommended_split"] == "val", "leaf_id"])
    test_leaves = set(pv_clean.loc[pv_clean["recommended_split"] == "test", "leaf_id"])
    assert (
        len(train_leaves & val_leaves) == 0
        and len(train_leaves & test_leaves) == 0
        and len(val_leaves & test_leaves) == 0
    ), "Fuga de leaf_id!"

    for hash_column in ("md5", "dhash"):
        split_hashes = {
            split: set(clean.loc[clean["recommended_split"] == split, hash_column])
            for split in ("train", "val", "test")
        }
        assert (
            len(split_hashes["train"] & split_hashes["val"]) == 0
            and len(split_hashes["train"] & split_hashes["test"]) == 0
            and len(split_hashes["val"] & split_hashes["test"]) == 0
        ), f"Fuga de {hash_column}!"


def build_clean_manifest(
    df: pd.DataFrame,
    val_fraction: float = 0.10,
    seed: int = 42,
) -> tuple[pd.DataFrame, dict]:
    if not 0 < val_fraction < 1:
        raise ValueError("val_fraction debe estar entre 0 y 1.")

    manifest = df.copy()

    manifest["recommended_split"] = manifest["official_split"].copy()
    pv_train_mask = (manifest["dataset"] == "PlantVillage") & (
        manifest["official_split"] == "train"
    )
    pv_train_df = manifest[pv_train_mask]
    pv_groups = pv_train_df["leaf_id"].where(
        pv_train_df["leaf_id"] != "", pv_train_df["image_id"]
    )

    rng = np.random.default_rng(seed)
    val_groups = set()
    for group_indices in pv_train_df.groupby("unified_label").groups.values():
        unique_groups = np.array(sorted(pv_groups.loc[group_indices].unique()))
        count_val = max(1, round(len(unique_groups) * val_fraction))
        chosen = rng.choice(unique_groups, size=count_val, replace=False)
        val_groups.update(chosen.tolist())

    pv_to_val = pv_train_mask & pv_groups.reindex(manifest.index).isin(val_groups)
    manifest.loc[pv_to_val, "recommended_split"] = "val"

    manifest["exclude_reason"] = ""
    manifest.loc[manifest["is_corrupt"], "exclude_reason"] = "corrupt"
    manifest.loc[
        (manifest["exclude_reason"] == "") & manifest["is_tiny"], "exclude_reason"
    ] = "tiny_lt64px"
    manifest.loc[
        (manifest["exclude_reason"] == "")
        & (manifest["recommended_split"] == "unassigned"),
        "exclude_reason",
    ] = "unassigned_split"

    pv_test_leaves = set(
        manifest.loc[
            (manifest["dataset"] == "PlantVillage")
            & (manifest["recommended_split"] == "test")
            & (manifest["leaf_id"] != ""),
            "leaf_id",
        ]
    )
    pv_leaf_leak_mask = (
        (manifest["exclude_reason"] == "")
        & (manifest["dataset"] == "PlantVillage")
        & (manifest["recommended_split"] != "test")
        & (manifest["leaf_id"].isin(pv_test_leaves))
    )
    manifest.loc[pv_leaf_leak_mask, "exclude_reason"] = "cross_split_leak_leaf_id"

    split_priority = {"test": 0, "val": 1, "train": 2, "unassigned": 3}
    manifest["_split_prio"] = manifest["recommended_split"].map(split_priority).fillna(3)
    manifest["_area"] = manifest["width"] * manifest["height"]

    valid_indices = manifest[manifest["exclude_reason"] == ""].sort_values(
        by=["_split_prio", "has_copy_suffix", "_area", "image_id"],
        ascending=[True, True, False, True],
    ).index

    seen_md5, seen_dhash = {}, {}
    for index in valid_indices:
        split = manifest.at[index, "recommended_split"]
        md5 = manifest.at[index, "md5"]
        dhash = manifest.at[index, "dhash"]
        reason = ""
        if md5 and md5 in seen_md5:
            reason = "cross_split_leak_md5" if seen_md5[md5] != split else "duplicate_md5"
        elif dhash and dhash in seen_dhash:
            reason = (
                "cross_split_leak_dhash"
                if seen_dhash[dhash] != split
                else "duplicate_dhash"
            )

        if reason:
            manifest.at[index, "exclude_reason"] = reason
        else:
            if md5:
                seen_md5[md5] = split
            if dhash:
                seen_dhash[dhash] = split

    manifest["keep_for_training"] = manifest["exclude_reason"] == ""

    kept_labels = sorted(
        manifest.loc[manifest["keep_for_training"], "unified_label"].unique()
    )
    label_to_idx = {label: index for index, label in enumerate(kept_labels)}
    manifest["label_idx"] = (
        manifest["unified_label"].map(label_to_idx).fillna(-1).astype(int)
    )

    train_kept = manifest[
        manifest["keep_for_training"] & (manifest["recommended_split"] == "train")
    ]
    class_train_counts = train_kept["unified_label"].value_counts()
    raw_weights = 1.0 / np.sqrt(class_train_counts)
    normalized_weights = (raw_weights / raw_weights.mean()).round(4)
    manifest["sample_weight"] = (
        manifest["unified_label"].map(normalized_weights).fillna(1.0)
    )
    manifest = manifest.drop(columns=["_split_prio", "_area"])

    clean = manifest[manifest["keep_for_training"]]

    mapping_payload = {
        "num_classes": len(kept_labels),
        "label_to_idx": label_to_idx,
        "idx_to_label": {str(index): label for label, index in label_to_idx.items()},
        "class_weights_train_sqrt": {
            label: float(weight) for label, weight in normalized_weights.items()
        },
        "shared_lab_wild_labels": sorted(
            clean.loc[clean["in_shared_classes"], "unified_label"].unique().tolist()
        ),
    }
    return manifest, mapping_payload
