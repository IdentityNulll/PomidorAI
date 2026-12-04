"""The single analysis seam.

Everything the app knows about plants comes from analyze(). The models live
in the vision/ package; this module is the only thing main.py calls. It runs
locally on CPU. Only when the local models are unsure or contradict each other,
and only if the cloud switch is on, is the photo shown to Claude for a second
opinion on the plant's name (vision/second_opinion.py). Disease detection
always stays local.

Three models, each doing only what it is good at:

  * A CLIP crop classifier covering the 22 curated crops, with prompts for
    every view of each - growing plant, leaf, and harvested hosil. One class
    per crop, so the answer never depends on guessing the view first.

  * PlantNet (PlantCLEF 2024, 7806 species) for everything outside those 22,
    and as a second opinion. Trained on wild flora rooted in the ground:
    excellent there, hopeless on harvested produce (0/7 in testing, calling
    a crate of grapes "Lemna gibba" - duckweed), weak on cultivated veg.

  The two are combined rather than switched between, because each is
  confidently wrong exactly where the other is right.

  * CLIP answers two yes/no questions the species model cannot: "is this a
    plant at all?" (otherwise a photo of a car returns a confident species)
    and "is this a close-up leaf?" (which gates the disease model).

  * A PlantVillage classifier reads disease, but only for the 14 crops it was
    trained on and only on close-up leaves. Everywhere else the health result
    is deliberately capped into the UI's "not sure" band.

Information shown about a plant comes in three tiers - a curated Uzbek
agronomy card, a Wikidata Uzbek name, or the bare scientific name. See
vision/names.py; we do not invent growing advice for species we have not
checked.

NOTE: the Uzbek content in data/plants.json and the disease names in
vision/labels.py are machine-written and still need agronomist review.
"""

from __future__ import annotations

import logging

from PIL import Image

from .vision import disease as disease_model
from .vision import names
from .vision import thresholds
from .vision import gates as clip_gate
from .vision import crops
from .vision import guide
from .vision import second_opinion
from .vision.identify import identify

logger = logging.getLogger(__name__)

# Shared with disease.py; see vision/thresholds.py for how 0.30 was measured.
UNSURE_BELOW = thresholds.UNSURE_BELOW
UNSURE_CAP = thresholds.UNSURE_CAP

# Above this the photo is close-up-leaf-like enough to trust the leaf model.
LEAF_REQUIRED = 0.55
# The leaf model must be at least this sure of the crop to override PlantNet.
CROP_MASS_REQUIRED = 0.60
# ...and PlantNet must be below this, or its answer stands. The species model
# knows 7806 plants; the leaf model knows 14 and cannot abstain.
PLANTNET_TRUSTED = 0.35
# Below this the photo probably is not a plant at all.
PLANT_REQUIRED = 0.35


EMPTY_INFO = {
    "description": "", "howItGrows": "", "water": "", "sunlight": "",
    "soil": "", "season": "", "commonDiseases": [], "careTips": [],
}


def analyze(image_path: str, corrections: list | None = None) -> dict:
    """Identify the plant in an image and assess its health.

    Args:
        image_path: absolute path to a normalised JPEG on local disk.
        corrections: (plant_id, embedding) rows the user has corrected before.
            Checked first - a close match overrides both models.

    Returns:
        {
          "plant":  {"id", "commonName", "scientificName", "confidence"},
          "health": {"predictions": [{"label", "confidence"}, ...]},
          "info":   {"description", "howItGrows", "water", "sunlight", "soil",
                     "season", "commonDiseases": [...], "careTips": [...]},
        }
        Confidences are calibrated probabilities in 0.0-1.0.
    """
    with Image.open(image_path) as handle:
        image = handle.convert("RGB")

    if not _looks_like_a_plant(image):
        logger.info("not a plant")
        return _unidentified()

    view, _view_confidence = crops.classify_view(image)
    local = identify(image, corrections)

    leafy = clip_gate.leafiness(image)
    is_leaf = leafy >= LEAF_REQUIRED
    reading = None
    if is_leaf:
        reading = disease_model.read_leaf(image)
        local.scientific, local.confidence = _refine_with_leaf(
            reading, local.scientific, local.confidence)
    if not local.scientific:
        logger.info("a plant, but not one we can name (view=%s)", view)
        return _unidentified()

    # The local answer in full first; Claude is consulted (once, for both the
    # name and the health) only if one of them needs a referee.
    scientific, confidence, source = local.scientific, local.confidence, local.source
    plant_id, common, info = _resolve(scientific)
    predictions = _assess(image, plant_id, confidence, reading, is_leaf, scientific)
    ask_plant = second_opinion.should_ask(local)
    if ask_plant or second_opinion.should_ask_health(predictions):
        verdict = second_opinion.consult(image, local)
        if ask_plant:
            scientific, confidence, source = second_opinion.decide(local, verdict)
            if (scientific, confidence) != (local.scientific, local.confidence):
                plant_id, common, info = _resolve(scientific)
                predictions = _assess(image, plant_id, confidence, reading, is_leaf, scientific)
        predictions = second_opinion.decide_health(predictions, verdict)

    logger.info("view=%s %s (%.2f) via %s leafy=%.2f",
                view, scientific, confidence, source, leafy)
    return {
        "view": view,
        "plant": {
            "id": plant_id,
            "commonName": common,
            "scientificName": scientific,
            "confidence": round(min(confidence, 1.0), 2),
            # Shown in the UI: who had the last word on the name.
            "checkedBy": "claude" if source.startswith("claude") else "",
        },
        "health": {"predictions": predictions},
        "info": info,
    }


def _looks_like_a_plant(image) -> bool:
    """CLIP gate. PlantNet always returns a species, even for a pizza."""
    ranked = dict(clip_gate.plantness(image))
    return ranked.get("plant", 0.0) >= PLANT_REQUIRED


def _refine_with_leaf(reading, scientific: str, confidence: float):
    """On a close-up leaf, let the leaf model have a say about the species.

    Only a say, never the last word when PlantNet is sure. The leaf model has
    14 classes and no way to answer "none of mine", so on a beet leaf it
    confidently says Tomato. Letting that override a correct PlantNet call
    turned a correct "Lavlagi 0.86" into "Pomidor 0.69" on one of the test
    photos. So it may only speak up when PlantNet is itself unsure.
    """
    leaf_id, mass = reading.best_crop()
    curated = names.by_plant_id(leaf_id) if leaf_id else None
    if not curated or mass < CROP_MASS_REQUIRED:
        return scientific, confidence

    if curated["scientificName"] == scientific:
        # Two independent models agreeing is the one case worth boosting.
        return scientific, max(confidence, mass)

    if confidence >= PLANTNET_TRUSTED:
        return scientific, confidence

    return curated["scientificName"], min(mass, UNSURE_CAP + 0.2)


def _resolve(scientific: str) -> tuple[str, str, dict]:
    """(plant_id, Uzbek display name, info card) for a scientific name."""
    curated = names.curated(scientific)
    if curated:
        info = {key: curated[key] for key in EMPTY_INFO}
        # plants.json stores disease library slugs; the card shows names.
        info["commonDiseases"] = [
            (guide.lookup(slug) or {}).get("name", slug)
            for slug in curated["commonDiseases"]
        ]
        return curated["id"], curated["commonName"], info

    uz = names.uzbek_name(scientific)
    info = dict(EMPTY_INFO)
    described = names.describe(scientific)
    if described:
        info["description"] = described
    return "wild", uz or "", info


def _assess(image, plant_id: str, confidence: float, reading, is_leaf: bool,
            scientific: str = "") -> list[dict]:
    """Health predictions, never more certain than the species they assume."""
    covered = plant_id in disease_model.CROP_BY_PLANT_ID

    if covered:
        predictions = disease_model.from_reading(
            reading if reading is not None else disease_model.read_leaf(image), plant_id
        )
    elif plant_id != "wild":
        predictions = disease_model.clip_fallback(image, plant_id, scientific)
    else:
        # No disease model and no prompts we trust for an arbitrary species.
        predictions = [guide.describe_disease("noaniq", UNSURE_CAP)]

    if (covered and not is_leaf) or confidence < UNSURE_BELOW or plant_id == "wild":
        return disease_model.unsure(predictions)
    return predictions


def _unidentified() -> dict:
    """Result for a photo that is not a plant.

    Shape stays identical; confidences sit under UNSURE_BELOW so the UI shows
    "Ishonchim komil emas" for both the plant and the health section.
    """
    return {
        "view": "",
        "plant": {"id": "unknown", "commonName": "", "scientificName": "", "confidence": 0.0,
                  "checkedBy": ""},
        "health": {"predictions": [guide.describe_disease("noaniq", 0.0)]},
        "info": dict(EMPTY_INFO),
    }
