"""Recognising the 22 curated crops, from any angle, plus what view it is.

People photograph whatever is in front of them: the growing bush, a single
leaf, or the hosil in a crate. Two facts drove this design:

  * PlantNet is trained on PlantCLEF - wild flora rooted in the ground. On
    harvested produce it scored 0/7, answering "Lemna gibba" (duckweed) for
    a crate of grapes and "Salvinia molesta" for a heap of potatoes. It is
    also weak on cultivated vegetables, which PlantCLEF under-represents.

  * CLIP compared against prompts covering all three views of each crop
    scored 7/7 on that produce and 10/14 on a labelled set of real garden
    photos.

So this module gives every curated crop ONE class spanning plant, leaf and
harvest. The answer then does not depend on first guessing the view right -
which was the flaw in the previous attempt, where a pepper bush was read as
"hosil" and came back as quince.

`classify_view` is kept separately, but only to tell the user what the app
thinks it is looking at. It no longer routes anything.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL.Image import Image

from .gates import _image_vector, _scale, _softmax, _text_vectors
from .prompts import CROP_OTHER, CROP_PROMPTS, VIEW_HARVEST, VIEW_LEAF, VIEW_PLANT, VIEW_PROMPTS

__all__ = [
    "CROP_OTHER", "VIEW_HARVEST", "VIEW_LEAF", "VIEW_PLANT",
    "classify_view", "identify_crop", "identify_crop_by_prompt",
]

HEAD_FILE = Path(__file__).parent / "weights" / "crop_head.npz"

# How much of the answer comes from the trained head versus the prompts.
# They fail differently - the head knows what these crops look like in
# photographs, the prompts generalise to views the training set happened to
# miss - so the two are blended rather than switched between. Tuned by
# scripts/evaluate.py against the real labelled sets.
HEAD_WEIGHT = 0.7


def _pooled_scores(image: Image, groups: dict[str, list[str]]) -> list[tuple[str, float]]:
    """Softmax over groups of prompts, max-pooled within each group.

    Max-pooling means one good phrasing is enough, and a group is not
    rewarded merely for listing more alternatives.
    """
    texts: list[str] = []
    owners: list[str] = []
    for key, prompts in groups.items():
        for prompt in prompts:
            texts.append(f"a photo of {prompt}")
            owners.append(key)

    logits = _scale() * (_image_vector(image) @ _text_vectors(tuple(texts)).T)

    pooled: dict[str, float] = {}
    for owner, logit in zip(owners, logits):
        pooled[owner] = max(pooled.get(owner, -np.inf), float(logit))

    keys = list(pooled)
    probabilities = _softmax(np.array([pooled[k] for k in keys]))
    scored = list(zip(keys, (float(p) for p in probabilities)))
    scored.sort(key=lambda item: item[1], reverse=True)
    return scored


@lru_cache(maxsize=1)
def _head():
    """The trained crop head, or None if this checkout has no weights."""
    if not HEAD_FILE.exists():
        return None
    blob = np.load(HEAD_FILE, allow_pickle=True)
    return blob["weights"], blob["bias"], [str(x) for x in blob["labels"]]


def identify_crop_by_prompt(image: Image) -> list[tuple[str, float]]:
    """Prompt-only identification; the fallback when no head is trained."""
    return _pooled_scores(image, CROP_PROMPTS)


def identify_crop(image: Image) -> list[tuple[str, float]]:
    """Which curated crop is this? (plants.json ids, best first)

    CROP_OTHER may win, meaning "a plant, but not one of ours" - the caller
    should then fall back to the 7806-species model.
    """
    head = _head()
    if head is None:
        return identify_crop_by_prompt(image)

    weights, bias, labels = head
    head_probabilities = _softmax(_image_vector(image) @ weights + bias)

    prompted = dict(identify_crop_by_prompt(image))
    prompt_probabilities = np.array(
        [prompted.get(label, 1e-9) for label in labels], dtype=np.float64
    )

    blended = head_probabilities**HEAD_WEIGHT * prompt_probabilities ** (1 - HEAD_WEIGHT)
    blended /= blended.sum()

    scored = [(label, float(p)) for label, p in zip(labels, blended)]
    scored.sort(key=lambda item: item[1], reverse=True)
    return scored


def classify_view(image: Image) -> tuple[str, float]:
    """Harvested produce, growing plant, or leaf close-up?

    Shown to the user so they can see what the app read the photo as. It
    deliberately does not pick which model runs: an earlier version routed
    on this and a misread view produced confident wrong answers.
    """
    return _pooled_scores(image, VIEW_PROMPTS)[0]
