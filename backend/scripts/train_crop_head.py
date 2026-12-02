"""Train a crop classifier on frozen CLIP features, and only keep it if it wins.

The app currently identifies the 22 curated crops with hand-written CLIP
prompts. Prompts are a guess at what words describe a plant; a head trained
on actual photographs learns what the plant looks like. This fits that head.

CLIP stays frozen - only a softmax layer on top of its embeddings is
trained, which runs on a laptop CPU in minutes and needs hundreds of images
per class rather than millions.

    python backend/scripts/train_crop_head.py

Low resolution is trained for, not hoped for: every image is embedded again
at 640, 320 and 160 px with matching JPEG loss, because that is what arrives
from a phone on slow mobile data.

Writes app/vision/weights/crop_head.npz. The analyzer uses it only if it is
present, so deleting the file reverts to prompts.
"""

from __future__ import annotations

import argparse
import json
import random
import sys
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

DATASET = ROOT / "data" / "dataset"
OUT = ROOT / "app" / "vision" / "weights" / "crop_head.npz"
CACHE = ROOT / "data" / "crop_embeddings.npz"
BATCH = 32

# "full" is the clean image; the rest imitate a phone upload over bad signal.
VARIANTS = [(None, None), (640, 80), (320, 70), (160, 60)]


def degrade(image: Image.Image, size: int | None, quality: int | None) -> Image.Image:
    out = image
    if size:
        out = out.copy()
        out.thumbnail((size, size), Image.Resampling.LANCZOS)
    if quality:
        buffer = BytesIO()
        out.save(buffer, format="JPEG", quality=quality)
        buffer.seek(0)
        out = Image.open(buffer).convert("RGB")
    return out


def _embed_batch(bundle, images) -> np.ndarray:
    with bundle.torch.no_grad():
        features = bundle.clip.get_image_features(
            **bundle.clip_processor(images=images, return_tensors="pt")
        )
        features = features.pooler_output if hasattr(features, "pooler_output") else features
        features = features / features.norm(dim=-1, keepdim=True)
        return features.numpy().astype(np.float32)


def embed_dataset(labels: list[str], test_fraction: float, seed: int, use_cache: bool):
    """Embed every image at every variant, split by image rather than variant.

    Variants of one photo are near-duplicates; letting them straddle the
    split would leak the test set into training and report an accuracy the
    model does not have.
    """
    paths, targets = [], []
    for index, label in enumerate(labels):
        for path in sorted((DATASET / label).glob("*.jpg")):
            paths.append(path)
            targets.append(index)

    if use_cache and CACHE.exists():
        blob = np.load(CACHE, allow_pickle=True)
        if list(blob["labels"]) == labels and int(blob["count"]) == len(paths):
            print(f"  reusing cached embeddings ({CACHE})")
            return (blob["train_x"], blob["train_y"]), (blob["test_x"], blob["test_y"])
        print("  cache is stale, re-embedding")

    from app.vision.models import load

    bundle = load()

    random.seed(seed)
    order = list(range(len(paths)))
    random.shuffle(order)
    held_out = set(order[: int(len(order) * test_fraction)])

    jobs = []  # (split, image, label index)
    for position, (path, target) in enumerate(zip(paths, targets)):
        try:
            with Image.open(path) as handle:
                image = handle.convert("RGB")
        except Exception:
            continue
        split = "test" if position in held_out else "train"
        # The test set uses clean images only; per-resolution behaviour is
        # measured separately.
        for size, quality in (VARIANTS if split == "train" else VARIANTS[:1]):
            try:
                jobs.append((split, degrade(image, size, quality), target))
            except Exception:
                continue

    print(f"  {len(jobs)} embeddings to compute", flush=True)
    rows: dict[str, list] = {"train": [], "test": []}
    for start in range(0, len(jobs), BATCH):
        chunk = jobs[start : start + BATCH]
        for (split, _img, target), vector in zip(chunk, _embed_batch(bundle, [j[1] for j in chunk])):
            rows[split].append((vector, target))
        if start % (BATCH * 20) == 0:
            print(f"  {start}/{len(jobs)}", flush=True)

    def stack(key):
        return (
            np.stack([r[0] for r in rows[key]]).astype(np.float32),
            np.array([r[1] for r in rows[key]], dtype=np.int64),
        )

    train, test = stack("train"), stack("test")
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    np.savez(CACHE, train_x=train[0], train_y=train[1], test_x=test[0], test_y=test[1],
             labels=np.array(labels), count=len(paths))
    return train, test


def train_softmax(features, answers, classes, epochs, learning_rate, weight_decay):
    """Multinomial logistic regression, full batch, with momentum.

    CLIP features are L2-normalised so gradients are small; a timid learning
    rate leaves this badly undertrained. Class weights counter the imbalance
    between the large negative class and each crop - without them the model
    learns to answer "not a crop" far too readily.
    """
    rng = np.random.default_rng(0)
    weights = rng.normal(0, 0.01, (features.shape[1], classes)).astype(np.float32)
    bias = np.zeros(classes, dtype=np.float32)
    onehot = np.eye(classes, dtype=np.float32)[answers]

    counts = np.bincount(answers, minlength=classes).astype(np.float32)
    class_weight = (counts.sum() / (classes * np.maximum(counts, 1))).astype(np.float32)
    sample_weight = class_weight[answers][:, None]
    normaliser = sample_weight.sum()

    weight_velocity = np.zeros_like(weights)
    bias_velocity = np.zeros_like(bias)

    for epoch in range(epochs):
        logits = features @ weights + bias
        logits -= logits.max(axis=1, keepdims=True)
        probabilities = np.exp(logits)
        probabilities /= probabilities.sum(axis=1, keepdims=True)

        error = (probabilities - onehot) * sample_weight / normaliser
        weight_velocity = 0.9 * weight_velocity + features.T @ error + weight_decay * weights
        bias_velocity = 0.9 * bias_velocity + error.sum(axis=0)
        weights -= learning_rate * weight_velocity
        bias -= learning_rate * bias_velocity

        if epoch % 500 == 0 or epoch == epochs - 1:
            loss = -(np.log(probabilities[np.arange(len(answers)), answers] + 1e-9)
                     * sample_weight[:, 0]).sum() / normaliser
            print(f"  epoch {epoch:>5}  loss {loss:.4f}", flush=True)

    return weights, bias


def accuracy(features, answers, weights, bias) -> float:
    return float(((features @ weights + bias).argmax(axis=1) == answers).mean())


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=4000)
    parser.add_argument("--learning-rate", type=float, default=10.0)
    parser.add_argument("--weight-decay", type=float, default=1e-4)
    parser.add_argument("--no-cache", action="store_true")
    args = parser.parse_args()

    if not DATASET.exists():
        print("no dataset; run backend/scripts/fetch_dataset.py first")
        return 1

    labels = sorted(d.name for d in DATASET.iterdir() if d.is_dir() and any(d.glob("*.jpg")))
    print(f"{len(labels)} classes: {', '.join(labels)}")

    (train_x, train_y), (test_x, test_y) = embed_dataset(labels, 0.2, 0, not args.no_cache)
    print(f"train rows {len(train_x)}, held-out images {len(test_x)}")

    weights, bias = train_softmax(
        train_x, train_y, len(labels), args.epochs, args.learning_rate, args.weight_decay
    )

    print(f"\ntrain accuracy {accuracy(train_x, train_y, weights, bias):.3f}")
    print(f"held-out accuracy {accuracy(test_x, test_y, weights, bias):.3f}")

    print("\nper class (held out):")
    predicted = (test_x @ weights + bias).argmax(axis=1)
    for index, label in enumerate(labels):
        mask = test_y == index
        if mask.sum():
            print(f"  {label:<16}{mask.sum():>4} {(predicted[mask] == index).mean():>7.0%}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    np.savez(OUT, weights=weights, bias=bias, labels=np.array(labels))
    print(f"\nsaved {OUT} ({OUT.stat().st_size // 1024} KB)")
    print("Now run scripts/evaluate.py - adopt this only if the real sets improve.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
