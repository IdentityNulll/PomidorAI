"""Claude as a referee: when it is asked, and how far its answer is trusted.

Claude itself is faked; these pin the rules, not the model.
"""

import pytest

from app import assistant, cloud
from app.vision import second_opinion as so
from app.vision.identify import Local

ROSE = "Rosa hybrida"
CHERRY = "Prunus avium"
TOMATO = "Solanum lycopersicum"


@pytest.fixture
def cloud_on(monkeypatch):
    monkeypatch.setenv("POMIDORAI_CLOUD", "1")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")


def rose_vs_cherry(confidence=0.75):
    """The real failure: prompts say rose, PlantNet says cherry."""
    return Local(ROSE, confidence, "crop-prompts", [(ROSE, confidence), (CHERRY, 0.48)])


def verdict(crop_id="other", scientific="", confidence=0.9, is_plant=True):
    return {"is_plant": is_plant, "crop_id": crop_id, "scientific_name": scientific,
            "confidence": confidence, "reason": "test"}


# ---- when Claude is asked ---------------------------------------------------

def test_not_asked_when_the_cloud_is_off():
    assert not so.should_ask(rose_vs_cherry())


def test_asked_when_the_local_models_disagree(cloud_on):
    assert so.should_ask(rose_vs_cherry(0.9))


def test_asked_when_the_local_answer_is_unsure(cloud_on):
    assert so.should_ask(Local(TOMATO, 0.4, "agree"))


def test_not_asked_when_both_models_agree(cloud_on):
    assert not so.should_ask(Local(TOMATO, 0.95, "agree"))


def test_not_asked_when_the_user_already_corrected_this_photo(cloud_on):
    assert not so.should_ask(Local(TOMATO, 0.2, "correction"))


def test_review_leaves_a_confident_agreement_alone(cloud_on, monkeypatch):
    def boom(*_):
        raise AssertionError("Claude must not be called")

    monkeypatch.setattr(cloud, "examine", boom)
    assert not so.should_ask(Local(TOMATO, 0.97, "agree"))


# ---- how far Claude is trusted ----------------------------------------------

def test_picking_a_plant_a_local_model_named_switches_to_it():
    name, confidence, source = so.decide(rose_vs_cherry(), verdict("cherry", CHERRY, 0.92))
    assert name == CHERRY and source == "claude"
    assert confidence == so.CAP_CANDIDATE  # never shown as more than 0.90


def test_agreeing_keeps_the_answer_and_raises_confidence():
    name, confidence, source = so.decide(Local(TOMATO, 0.5, "plantnet", []),
                                         verdict("tomato", TOMATO, 0.9))
    assert (name, source) == (TOMATO, "claude-agreed") and confidence == 0.9


def test_an_unseen_plant_needs_claude_to_be_sure():
    sure = so.decide(rose_vs_cherry(), verdict("other", "Populus alba", 0.8))
    assert sure[0] == "Populus alba" and sure[1] == so.CAP_NEW

    unsure = so.decide(rose_vs_cherry(), verdict("other", "Populus alba", 0.6))
    # Two answers, neither trusted: the app says it is not sure.
    assert unsure[0] == ROSE and unsure[1] < 0.30 and unsure[2] == "claude-unsure"


def test_no_plant_means_not_sure():
    _, confidence, source = so.decide(rose_vs_cherry(), verdict(is_plant=False))
    assert confidence < 0.30 and source == "claude-unsure"


def test_a_hesitant_disagreement_still_means_not_sure():
    """The real case: rose 0.75 locally, Claude 'Populus?' at 0.4."""
    name, confidence, source = so.decide(rose_vs_cherry(), verdict("other", "Populus", 0.4))
    assert name == ROSE and confidence < 0.30 and source == "claude-unsure"


def test_a_hesitant_agreement_changes_nothing():
    assert so.decide(rose_vs_cherry(), verdict("rose", ROSE, 0.3)) == (ROSE, 0.75, "crop-prompts")


def test_a_genus_matches_the_species_a_local_model_named():
    local = Local(ROSE, 0.75, "crop-prompts", [(ROSE, 0.75), ("Populus tristis", 0.09)])
    assert so.decide(local, verdict("other", "Populus", 0.7))[0] == "Populus tristis"


def test_no_answer_or_garbage_keeps_the_local_result():
    local = rose_vs_cherry()
    assert so.decide(local, None) == (ROSE, 0.75, "crop-prompts")
    assert so.decide(local, {"confidence": "lots"}) == (ROSE, 0.75, "crop-prompts")


def test_the_prompt_lists_the_crops_and_the_local_guesses():
    prompt = so.build_prompt(rose_vs_cherry())
    assert "- cherry:" in prompt and "Prunus avium (48%)" in prompt


# ---- chat falls back to the local model -------------------------------------

async def _collect(gen):
    return "".join([chunk async for chunk in gen])


@pytest.mark.anyio
async def test_chat_uses_the_local_model_when_claude_is_down(cloud_on, monkeypatch):
    async def down(_system, _messages):
        raise cloud.CloudUnavailable("offline")
        yield  # pragma: no cover

    async def local(_messages):
        yield "mahalliy javob"

    monkeypatch.setattr(cloud, "stream_chat", down)
    monkeypatch.setattr(assistant, "_stream_local", local)
    messages = assistant.build_messages(None, [{"role": "user", "content": "Salom"}])
    assert await _collect(assistant.stream_reply(messages)) == "mahalliy javob"


@pytest.mark.anyio
async def test_chat_prefers_claude_when_it_answers(cloud_on, monkeypatch):
    async def claude(system, messages):
        assert "Uzbek" in system and messages[-1]["content"] == "Salom"
        yield "Claude javobi"

    monkeypatch.setattr(cloud, "stream_chat", claude)
    messages = assistant.build_messages(None, [{"role": "user", "content": "Salom"}])
    assert await _collect(assistant.stream_reply(messages)) == "Claude javobi"


# ---- credit guard -----------------------------------------------------------

def test_daily_cap_stops_cloud_calls(tmp_path, monkeypatch):
    monkeypatch.setattr(cloud, "USAGE_FILE", tmp_path / "usage.json")
    assert cloud._spend("photos", 2) and cloud._spend("photos", 2)
    assert not cloud._spend("photos", 2)
    assert cloud.usage_today()["photos"] == 2


def test_agreement_never_lowers_confidence():
    _, confidence, _ = so.decide(Local("Rosa", 1.0, "plantnet", []), verdict("rose", "Rosa", 0.9))
    assert confidence == 1.0


# ---- health ------------------------------------------------------------------

from app.vision import guide  # noqa: E402


def local_health(slug="noaniq", confidence=0.2):
    return [guide.describe_disease(slug, confidence), guide.describe_disease("soglom", 0.1)]


def health_verdict(status="disease", slug="kokkomikoz", confidence=0.85):
    return {**verdict(), "health": {"status": status, "disease_slug": slug,
                                    "confidence": confidence, "reason": "test"}}


def test_health_is_reviewed_only_when_the_local_result_is_a_guess(cloud_on):
    assert so.should_ask_health(local_health("noaniq", 0.2))
    assert so.should_ask_health(local_health("alternarioz", 0.45))
    assert not so.should_ask_health(local_health("alternarioz", 0.93))


def test_health_review_is_off_without_the_cloud():
    assert not so.should_ask_health(local_health())


def test_a_sure_claude_names_a_library_disease_with_our_advice():
    result = so.decide_health(local_health(), health_verdict())
    top = result[0]
    assert top["slug"] == "kokkomikoz" and top["checkedBy"] == "claude"
    assert top["confidence"] == so.HEALTH_CAP_NEW
    assert top["whatToDo"], "the advice comes from our library"


def test_claude_cannot_invent_a_disease():
    before = local_health()
    assert so.decide_health(before, health_verdict(slug="made-up-blight")) == before
    assert so.decide_health(before, health_verdict(slug="noaniq")) == before


def test_a_hesitant_or_unclear_health_view_changes_nothing():
    before = local_health()
    assert so.decide_health(before, health_verdict(confidence=0.4)) == before
    assert so.decide_health(before, health_verdict(status="unclear", slug="")) == before
    assert so.decide_health(before, None) == before


def test_healthy_maps_to_the_healthy_card():
    result = so.decide_health(local_health("alternarioz", 0.4), health_verdict("healthy", "", 0.9))
    assert result[0]["slug"] == "soglom"


def test_agreeing_on_a_disease_only_raises_confidence():
    result = so.decide_health(local_health("alternarioz", 0.55), health_verdict(slug="alternarioz", confidence=0.95))
    assert result[0]["slug"] == "alternarioz" and result[0]["confidence"] == so.HEALTH_CAP_AGREE


def test_autumn_colour_is_in_the_library_not_called_a_disease():
    entry = guide.lookup("kuzgi-sargayish")
    assert "kasallik emas" in entry["whatIsIt"].lower()


def test_a_contested_confident_local_disease_becomes_not_sure():
    """Real case: autumn cherry leaf, local 'un-shudring' 0.91, Claude 'autumn' 0.60."""
    result = so.decide_health(local_health("un-shudring", 0.91),
                              health_verdict(slug="kuzgi-sargayish", confidence=0.6))
    assert result[0]["slug"] == "un-shudring" and result[0]["confidence"] < 0.30
