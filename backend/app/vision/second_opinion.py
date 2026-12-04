"""When to ask Claude about a photo, and how far to trust what it says.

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
from . import names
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


def should_ask(local: Local) -> bool:
    if not cloud.enabled() or local.source == "correction":
        return False
    return local.confidence < REVIEW_BELOW or local.source in DISAGREEMENT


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
        "reason: one short English sentence on what you saw."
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


def review(image, local: Local) -> tuple[str, float, str]:
    """The final (scientific, confidence, source); asks Claude only if needed."""
    if not should_ask(local):
        return local.scientific, local.confidence, local.source
    verdict = cloud.identify(image, build_prompt(local))
    result = decide(local, verdict)
    logger.info("second opinion: local %s %.2f (%s) -> %s %.2f (%s); claude said %s",
                local.scientific, local.confidence, local.source, *result,
                verdict and {k: verdict.get(k) for k in ("crop_id", "scientific_name", "confidence")})
    return result
