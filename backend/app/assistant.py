"""The chat assistant: a local language model, grounded in the scan.

Runs through Ollama on this machine - no external AI service, nothing leaves
the computer. The model never sees the photo; it sees what the vision models
concluded about it, plus the plant card and the disease library entries, so
its answers stay tied to the same checked text the app already shows.

Configure with:
  POMIDORAI_LLM_MODEL  - an Ollama model tag (default below)
  POMIDORAI_OLLAMA_URL - where Ollama listens (default localhost:11434)
"""

from __future__ import annotations

import json
import logging
import os
from collections.abc import AsyncIterator

import httpx

from . import cloud
from .vision import guide, names

logger = logging.getLogger(__name__)

MODEL = os.environ.get("POMIDORAI_LLM_MODEL", "gemma3:4b")
OLLAMA_URL = os.environ.get("POMIDORAI_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")

# Only the most recent turns go back to the model. A 4B model on a CPU slows
# down sharply with long context, and old turns rarely matter here.
HISTORY_TURNS = 10
MAX_MESSAGE_CHARS = 1000

RULES = """You are "PomidorAI yordamchisi", a helper for farmers and gardeners in Uzbekistan.

How to answer:
- ALWAYS reply in Uzbek, Latin script, with correct spelling (o', g', sh, ch). Never in English or Russian.
- Use very simple, everyday words, as if explaining to a 12-year-old. Short sentences. No Latin names, no jargon.
- Keep answers short: 3-6 sentences or a short list, at most about 120 words.
- The reference text below is checked, correct Uzbek. Prefer its facts and its wording over your own.
- The scan comes from an automatic image check and CAN BE WRONG. Mention this only if the confidence is below 60%.
- NEVER name a pesticide, fungicide, insecticide, chemical product or dose. Only when the user asks about medicine or spraying, say: "Dori tanlash uchun agronom bilan maslahatlashing."
- Give practical, safe steps: removing sick leaves, watering at the root, spacing plants, crop rotation, cleaning tools.
- Say "Aniq bilmayman" ONLY when the answer is truly unknown. Never invent facts.
- Only talk about plants, gardening and farming. Politely decline other topics in one sentence.

"""


def _plant_block(result: dict) -> list[str]:
    plant = result.get("plant", {})
    if not plant.get("commonName") and not plant.get("scientificName"):
        return ["Photo: no plant could be identified."]

    name = plant.get("commonName") or plant.get("scientificName")
    lines = [
        f"Plant: {name} ({plant.get('scientificName', '')}), "
        f"confidence {round(plant.get('confidence', 0) * 100)}%.",
    ]
    view = {"hosil": "harvested produce", "o'simlik": "growing plant", "barg": "leaf close-up"}
    if result.get("view") in view:
        lines.append(f"The photo shows: {view[result['view']]}.")

    curated = names.by_plant_id(plant.get("id", ""))
    if curated:
        lines.append("Plant card (Uzbek):")
        for key in ("description", "water", "sunlight", "soil", "season"):
            if curated.get(key):
                lines.append(f"  {key}: {curated[key]}")
        for tip in curated.get("careTips", []):
            lines.append(f"  tip: {tip}")
    return lines


def _health_block(result: dict) -> list[str]:
    predictions = result.get("health", {}).get("predictions", [])
    if not predictions:
        return []

    lines = ["Health check (most likely first):"]
    for prediction in predictions[:3]:
        lines.append(
            f"  - {prediction.get('label')}: {round(prediction.get('confidence', 0) * 100)}%"
        )

    # Full library text for the top two, so the model explains with the
    # app's own checked wording rather than inventing its own.
    for prediction in predictions[:2]:
        entry = guide.lookup(prediction.get("slug", ""))
        if not entry or prediction.get("slug") in {"soglom", "noaniq"}:
            continue
        lines.append(f"About {entry['name']} (Uzbek):")
        lines.append(f"  what it is: {entry['whatIsIt']}")
        for key, label in (("signs", "sign"), ("whatToDo", "do now"), ("prevent", "prevent")):
            for item in entry.get(key, []):
                lines.append(f"  {label}: {item}")
    return lines


def system_prompt(result: dict | None) -> str:
    """Rules plus, when there is one, everything the app knows about the scan."""
    if not result:
        return RULES + "\nThere is no scan in this conversation; answer general questions."
    context = _plant_block(result) + _health_block(result)
    return RULES + "\nSCAN INFORMATION:\n" + "\n".join(context)


def build_messages(result: dict | None, history: list[dict]) -> list[dict]:
    """The full message list for the model, trimmed to recent turns."""
    recent = [
        {"role": m["role"], "content": m["content"][:MAX_MESSAGE_CHARS]}
        for m in history
        if m.get("role") in {"user", "assistant"} and m.get("content")
    ][-HISTORY_TURNS * 2 :]
    return [{"role": "system", "content": system_prompt(result)}, *recent]


class AssistantUnavailable(RuntimeError):
    """Ollama is not running, or the model is not pulled."""


async def stream_reply(messages: list[dict]) -> AsyncIterator[str]:
    """Stream a reply: Claude when the cloud switch is on, else the local model.

    If Claude cannot be reached before it has said anything, the local model
    answers instead, so a dropped connection never leaves the farmer without
    a reply. Same system prompt and safety rules either way.
    """
    if cloud.enabled():
        started = False
        try:
            async for text in cloud.stream_chat(messages[0]["content"], messages[1:]):
                started = True
                yield text
            return
        except cloud.CloudUnavailable as exc:
            if started:
                logger.warning("chat: Claude stopped mid-answer (%s)", exc)
                return
            logger.warning("chat: Claude unavailable (%s); using the local model", exc)
    async for text in _stream_local(messages):
        yield text


async def _stream_local(messages: list[dict]) -> AsyncIterator[str]:
    """Stream the model's reply token by token from the local Ollama server."""
    payload = {
        "model": MODEL,
        "messages": messages,
        "stream": True,
        # Keep the model in memory between questions; loading it takes seconds.
        "keep_alive": "30m",
        "options": {"temperature": 0.3, "num_ctx": 4096},
    }
    timeout = httpx.Timeout(connect=5.0, read=180.0, write=30.0, pool=5.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            async with client.stream("POST", f"{OLLAMA_URL}/api/chat", json=payload) as response:
                if response.status_code == 404:
                    raise AssistantUnavailable(f"model {MODEL} is not pulled")
                response.raise_for_status()
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    chunk = json.loads(line)
                    if chunk.get("error"):
                        raise AssistantUnavailable(chunk["error"])
                    text = chunk.get("message", {}).get("content", "")
                    if text:
                        yield text
                    if chunk.get("done"):
                        return
    except httpx.ConnectError as exc:
        raise AssistantUnavailable("Ollama is not running") from exc


async def status() -> dict:
    """Whether the assistant can answer right now, for the UI to check."""
    if cloud.enabled():
        return {"available": True, "model": cloud.CHAT_MODEL, "cloud": True}
    try:
        async with httpx.AsyncClient(timeout=3.0) as client:
            response = await client.get(f"{OLLAMA_URL}/api/tags")
            response.raise_for_status()
            tags = {m["name"] for m in response.json().get("models", [])}
    except (httpx.HTTPError, ValueError):
        return {"available": False, "model": MODEL, "cloud": False}
    available = MODEL in tags or f"{MODEL}:latest" in tags
    return {"available": available, "model": MODEL, "cloud": False}
