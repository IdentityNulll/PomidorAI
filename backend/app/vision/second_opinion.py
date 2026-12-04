"""When to ask Claude about a photo, and how far to trust what it says.

The same rules apply twice: to the plant's name (decide) and to its health
(decide_health). Claude is asked once per photo, for both, and only when the
local name or the local health result needs a referee.

Claude is a referee, not the identifier. The local models answer every
photo; Claude is asked only when they are unsure or contradict each other,
and its answer is weighed against what they put forward:

  * agrees with the local answer        -> keep it, more confident
  * picks something a local model named -> switch to it (capped at 0.90)
  * proposes something nobody named     -> switch only if Claude is sure
                                           (>= 0.75), capped at 0.80
  * disagrees, but not sure enough      -> neither answer is trusted: the
    to overrule                            result drops into "not sure"
  * sees no plant at all                -> "not sure"
  * cannot be reached                   -> the local answer, unchanged

Measured trigger: on the owner's yellow autumn fruit-tree leaves the crop
prompts said "rose" at 0.53-0.76 while PlantNet said cherry / apricot -
a disagreement, so these photos are exactly the ones that get reviewed.
"""

from __future__ import annotations

import logging

from .. import cloud
from . import guide, names
from .identify import Local
from .thresholds import UNSURE_BELOW

logger = logging.getLogger(__name__)

REVIEW_BELOW = 0.60       # local answers less sure than this get a review
DISAGREEMENT = {"plantnet", "crop-prompts"}
TRUST_NEW = 0.75          # Claude must be this sure to name an unseen plant
CAP_CANDIDATE = 0.90
CAP_NEW = 0.80
CAP = 0.95
NOT_SURE = round(UNSURE_BELOW - 0.01, 2)

HEALTH_REVIEW_BELOW = 0.60
HEALTH_CAP_AGREE = 0.90
HEALTH_CAP_LISTED = 0.85   # Claude picks a disease the local model also listed
HEALTH_CAP_NEW = 0.80
HEALTH_TRUST_NEW = 0.70
NOT_DISEASES = {"noaniq"}  # "unclear" is not an answer Claude may give


def should_ask(local: Local) -> bool:
    if not cloud.enabled() or local.source == "correction":
        return False
    return local.confidence < REVIEW_BELOW or local.source in DISAGREEMENT


def should_ask_health(predictions: list[dict]) -> bool:
    """The local health result is a guess: low, capped, or "unclear"."""
    if not cloud.enabled() or not predictions:
        return False
    top = predictions[0]
    return top.get("confidence", 0) < HEALTH_REVIEW_BELOW or top.get("slug") in NOT_DISEASES


def _same(a: str, b: str) -> bool:
    if not a or not b:
        return False
    a_id, b_id = names.id_for_scientific(a), names.id_for_scientific(b)
    if a_id and b_id:
        return a_id == b_id
    a_words, b_words = a.lower().split(), b.lower().split()
    if len(a_words) == 1 or len(b_words) == 1:  # a genus alone matches its species
        return a_words[0] == b_words[0]
    return a_words[:2] == b_words[:2]


def build_prompt(local: Local) -> str:
    crops = "\n".join(
        f"- {plant['id']}: {plant['commonName']} ({plant['scientificName']})"
        for plant in names._by_id().values()  # noqa: SLF001 - read-only list
    )
    guesses = "\n".join(f"- {name} ({round(score * 100)}%)" for name, score in local.candidates[:6])
    diseases = "\n".join(
        f"- {slug}: {entry['name']} ({entry.get('en', '')})"
        for slug in sorted(guide.known_slugs() - NOT_DISEASES - {"soglom"})
        for entry in [guide.lookup(slug)]
    )
    return (
        "You are checking a plant photo for a farming app in Uzbekistan. The photo may show a "
        "leaf close-up, a whole plant, or harvested produce; leaves may be in autumn colours "
        "(yellow, red, brown).\n\n"
        "Say which plant it is. If it is one of these crops, set crop_id to its id; otherwise "
        "set crop_id to \"other\".\n" + crops + "\n\n"
        "The app's own models guessed the following. They are often wrong on exactly this kind of "
        "photo, so judge from the image itself:\n" + (guesses or "- (none)") + "\n\n"
        "Always give the scientific name (genus and species, or the genus alone if that is all "
        "you can tell). confidence is your honest probability, 0 to 1 - use a low value if the "
        "photo does not show enough to be sure. Set is_plant to false if there is no plant. "
        "reason: one short English sentence on what you saw.\n\n"
        "Then judge its health. status is \"healthy\", \"disease\" or \"unclear\" (use unclear "
        "when the photo cannot show it, e.g. a whole field from far away). For \"disease\", "
        "disease_slug MUST be one of these ids - pests and non-disease causes such as autumn "
        "colour or nutrient shortage are listed too; if none fits, answer \"unclear\":\n"
        + diseases + "\n"
        "For healthy or unclear, set disease_slug to \"\". health.confidence is your honest "
        "probability; health.reason one short English sentence."
    )


def decide(local: Local, verdict: dict | None) -> tuple[str, float, str]:
    """(scientific, confidence, source) after weighing Claude's verdict."""
    if not verdict:
        return local.scientific, local.confidence, local.source
    try:
        sure = max(0.0, min(float(verdict.get("confidence", 0)), 1.0))
    except (TypeError, ValueError):
        return local.scientific, local.confidence, local.source

    if not verdict.get("is_plant", True):
        return local.scientific, min(local.confidence, NOT_SURE), "claude-unsure"

    curated = names.by_plant_id(str(verdict.get("crop_id", "")))
    target = curated["scientificName"] if curated else str(verdict.get("scientific_name", "")).strip()
    if not target:
        return local.scientific, local.confidence, local.source

    if _same(target, local.scientific):
        if sure < 0.5:
            return local.scientific, local.confidence, local.source
        return local.scientific, max(local.confidence, min(CAP, sure)), "claude-agreed"
    if sure < 0.5:
        # A hesitant "no" still means the local answer was contested.
        return local.scientific, min(local.confidence, NOT_SURE), "claude-unsure"
    named = next((name for name, _ in local.candidates if _same(target, name)), None)
    if named:
        # Prefer the fuller name a local model gave ("Populus" -> its species).
        best = named if len(named.split()) > len(target.split()) else target
        return best, min(CAP_CANDIDATE, sure), "claude"
    if sure >= TRUST_NEW:
        return target, min(CAP_NEW, sure), "claude"
    return local.scientific, min(local.confidence, NOT_SURE), "claude-unsure"


def consult(image, local: Local) -> dict | None:
    """One Claude call for both questions; None if off, unreachable or capped."""
    verdict = cloud.examine(image, build_prompt(local))
    logger.info("second opinion: local %s %.2f (%s); claude said %s",
                local.scientific, local.confidence, local.source,
                verdict and {k: verdict.get(k) for k in ("crop_id", "scientific_name", "confidence", "health")})
    return verdict


def decide_health(predictions: list[dict], verdict: dict | None) -> list[dict]:
    """The health list after weighing Claude's view, by the same rules as names.

    Claude may only answer with a library slug, so whatever it says comes with
    our own checked Uzbek advice - never advice it wrote itself.
    """
    health = (verdict or {}).get("health") or {}
    try:
        sure = max(0.0, min(float(health.get("confidence", 0)), 1.0))
    except (TypeError, ValueError):
        return predictions
    status = health.get("status")
    slug = "soglom" if status == "healthy" else str(health.get("disease_slug", ""))
    if status not in {"healthy", "disease"} or sure < 0.5:
        return predictions
    if slug in NOT_DISEASES or slug not in guide.known_slugs():
        return predictions

    top = predictions[0] if predictions else {}
    listed = any(p.get("slug") == slug for p in predictions)
    if top.get("slug") == slug:
        confidence = max(top.get("confidence", 0), min(HEALTH_CAP_AGREE, sure))
    elif listed:
        confidence = min(HEALTH_CAP_LISTED, sure)
    elif sure >= HEALTH_TRUST_NEW:
        confidence = min(HEALTH_CAP_NEW, sure)
    else:
        # Contested, and Claude is not sure enough to overrule: trust neither.
        # (Real case: an autumn cherry leaf the local model called powdery
        # mildew at 0.91; Claude said autumn colour at 0.60.)
        return [{**top, "confidence": min(top.get("confidence", 0), NOT_SURE), "checkedBy": "claude"},
                *predictions[1:]]
    checked = {**guide.describe_disease(slug, round(confidence, 2)), "checkedBy": "claude"}
    return [checked] + [p for p in predictions if p.get("slug") != slug][:2]
