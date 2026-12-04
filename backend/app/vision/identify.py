"""Which plant is this? The local models' answer, before any second opinion."""

from __future__ import annotations

from dataclasses import dataclass, field

from . import crops, memory, names, plantnet


@dataclass
class Local:
    """The local answer, plus what the models considered on the way.

    source:
      correction   - the user corrected a near-identical photo before
      agree        - the crop classifier and PlantNet named the same plant
      plantnet     - they disagreed and PlantNet was more confident
      crop-prompts - they disagreed and the crop classifier was more confident
      plantnet-only - the crop classifier said "not one of our 22 crops"
    """

    scientific: str
    confidence: float
    source: str
    candidates: list[tuple[str, float]] = field(default_factory=list)


def identify(image, corrections=None) -> Local:
    """Combine remembered corrections, the crop classifier, and PlantNet.

    Neither model alone is enough. The crop prompts read harvested produce and
    cultivated vegetables PlantNet has never seen; PlantNet covers the other
    7784 species and rescues cases the prompts get wrong - it correctly
    called a beet leaf Beta vulgaris where the prompts said potato.

    A user correction outranks both models: if someone has already told the
    app what a photo like this is, that is better evidence than any prompt.
    """
    remembered = memory.recall(image, corrections or [])
    if remembered:
        plant_id, score = remembered
        curated = names.by_plant_id(plant_id)
        if curated:
            return Local(curated["scientificName"], score, "correction")

    crop_ranked = crops.identify_crop(image)[:3]
    species_ranked = plantnet.identify(image, 3)
    candidates = [
        (names.by_plant_id(crop_id)["scientificName"], score)
        for crop_id, score in crop_ranked
        if names.by_plant_id(crop_id)
    ] + list(species_ranked)

    crop_id, crop_score = crop_ranked[0]
    species, species_score = species_ranked[0]
    curated = names.by_plant_id(crop_id)

    if crop_id == crops.CROP_OTHER or not curated:
        return Local(species, species_score, "plantnet-only", candidates)
    if names.id_for_scientific(species) == crop_id:
        # Two independent models agreeing is the one case worth boosting.
        return Local(curated["scientificName"], max(crop_score, species_score), "agree", candidates)
    if species_score > crop_score:
        return Local(species, species_score, "plantnet", candidates)
    return Local(curated["scientificName"], crop_score, "crop-prompts", candidates)
