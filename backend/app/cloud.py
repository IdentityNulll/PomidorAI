"""Claude, used as a helper - never as the whole app.

Two jobs only:
  * a second opinion on a photo - which plant, and whether it looks sick -
    asked only when the local models are unsure or contradict each other
    (vision/second_opinion.py decides when, and how much to trust it). One
    call answers both questions, so the health check costs nothing extra;
  * the chat assistant's replies, with the local model as the fallback.

Claude may only name diseases from our own Uzbek library, so every answer
comes with checked, chemical-free advice. Everything here fails soft: no key,
no internet, a timeout or a refusal returns None / raises CloudUnavailable,
and the caller carries on with the local answer.

Switched on by POMIDORAI_CLOUD=1 plus ANTHROPIC_API_KEY (see backend/.env).
"""

from __future__ import annotations

import base64
import json
import logging
import os
from io import BytesIO
from typing import AsyncIterator

import hashlib
import threading
from datetime import date
from pathlib import Path

import anthropic
from PIL import Image

logger = logging.getLogger(__name__)

VISION_MODEL = os.environ.get("POMIDORAI_CLOUD_VISION_MODEL", "claude-opus-5-5")
CHAT_MODEL = os.environ.get("POMIDORAI_CLOUD_CHAT_MODEL", "claude-haiku-5-5")
# Long enough for Claude to look at a photo; short enough that a farmer is
# not left waiting when the network is bad - the local answer is ready.
VISION_TIMEOUT = 20.0
IMAGE_SIDE = 768  # plenty to tell leaves apart; keeps the upload small


# Credit guard. Each photo check costs about one US cent on Opus, a chat reply
# a tenth of that on Haiku; these caps keep a busy demo day affordable. Past a
# cap the app simply stays local until midnight.
DAILY_PHOTOS = int(os.environ.get("POMIDORAI_CLOUD_DAILY_PHOTOS", "150"))
DAILY_CHATS = int(os.environ.get("POMIDORAI_CLOUD_DAILY_CHATS", "300"))
USAGE_FILE = Path(__file__).resolve().parent.parent / "data" / "cloud_usage.json"
_usage_lock = threading.Lock()
# The same photo scanned twice (common in a demo) is answered from memory.
_verdicts: dict[str, dict] = {}
VERDICT_MEMORY = 500


def _spend(kind: str, limit: int) -> bool:
    """Count one call of `kind` today; False if today's cap is reached."""
    with _usage_lock:
        try:
            usage = json.loads(USAGE_FILE.read_text())
        except (OSError, ValueError):
            usage = {}
        today = date.today().isoformat()
        if usage.get("day") != today:
            usage = {"day": today}
        if usage.get(kind, 0) >= limit:
            return False
        usage[kind] = usage.get(kind, 0) + 1
        try:
            USAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
            USAGE_FILE.write_text(json.dumps(usage))
        except OSError:
            pass
        return True


def usage_today() -> dict:
    try:
        usage = json.loads(USAGE_FILE.read_text())
    except (OSError, ValueError):
        return {}
    return usage if usage.get("day") == date.today().isoformat() else {}


class CloudUnavailable(RuntimeError):
    """Claude could not be reached or declined; use the local path."""


def enabled() -> bool:
    switch = os.environ.get("POMIDORAI_CLOUD", "").lower() in {"1", "true", "yes"}
    return switch and bool(os.environ.get("ANTHROPIC_API_KEY"))


def _jpeg_b64(image: Image.Image) -> str:
    small = image.copy()
    small.thumbnail((IMAGE_SIDE, IMAGE_SIDE))
    buffer = BytesIO()
    small.convert("RGB").save(buffer, format="JPEG", quality=85)
    return base64.standard_b64encode(buffer.getvalue()).decode("ascii")


VERDICT_SCHEMA = {
    "type": "object",
    "properties": {
        "is_plant": {"type": "boolean"},
        "crop_id": {"type": "string"},
        "scientific_name": {"type": "string"},
        "confidence": {"type": "number"},
        "reason": {"type": "string"},
        "health": {
            "type": "object",
            "properties": {
                "status": {"type": "string", "enum": ["healthy", "disease", "unclear"]},
                "disease_slug": {"type": "string"},
                "confidence": {"type": "number"},
                "reason": {"type": "string"},
            },
            "required": ["status", "disease_slug", "confidence", "reason"],
            "additionalProperties": False,
        },
    },
    "required": ["is_plant", "crop_id", "scientific_name", "confidence", "reason", "health"],
    "additionalProperties": False,
}


def examine(image: Image.Image, prompt: str) -> dict | None:
    """Ask Claude which plant this is and whether it looks sick, or None."""
    if not enabled():
        return None
    data = _jpeg_b64(image)
    key = hashlib.sha256(data.encode("ascii")).hexdigest()
    if key in _verdicts:
        return _verdicts[key]
    if not _spend("photos", DAILY_PHOTOS):
        logger.warning("second opinion: daily limit of %d reached; staying local", DAILY_PHOTOS)
        return None
    try:
        client = anthropic.Anthropic(timeout=VISION_TIMEOUT, max_retries=1)
        response = client.messages.create(
            model=VISION_MODEL,
            max_tokens=3000,
            # A plant ID is not a hard reasoning task: low effort keeps the
            # second opinion to a few seconds.
            output_config={"effort": "low", "format": {"type": "json_schema", "schema": VERDICT_SCHEMA}},
            messages=[{
                "role": "user",
                "content": [
                    {"type": "image", "source": {
                        "type": "base64", "media_type": "image/jpeg", "data": data}},
                    {"type": "text", "text": prompt},
                ],
            }],
        )
    except anthropic.APIConnectionError:
        logger.warning("second opinion: no connection to Claude")
        return None
    except anthropic.APIStatusError as exc:
        logger.warning("second opinion: Claude returned %s", exc.status_code)
        return None
    if response.stop_reason != "end_turn":
        logger.warning("second opinion: stopped with %s", response.stop_reason)
        return None
    text = next((b.text for b in response.content if b.type == "text"), "")
    try:
        verdict = json.loads(text)
    except ValueError:
        logger.warning("second opinion: unreadable answer")
        return None
    verdict["model"] = VISION_MODEL
    if len(_verdicts) >= VERDICT_MEMORY:
        _verdicts.pop(next(iter(_verdicts)))
    _verdicts[key] = verdict
    return verdict


async def stream_chat(system: str, messages: list[dict]) -> AsyncIterator[str]:
    """Stream a chat reply from Claude. Raises CloudUnavailable on failure."""
    if not enabled():
        raise CloudUnavailable("cloud is off")
    if not _spend("chats", DAILY_CHATS):
        raise CloudUnavailable(f"daily limit of {DAILY_CHATS} chat replies reached")
    # The API wants the conversation to open with the user; a trimmed
    # history can start on an assistant turn.
    while messages and messages[0]["role"] != "user":
        messages = messages[1:]
    client = anthropic.AsyncAnthropic(timeout=30.0, max_retries=1)
    try:
        async with client.messages.stream(
            model=CHAT_MODEL,
            max_tokens=1500,
            system=system,
            messages=messages,
            # A farmer is waiting: short, plain answers need no long thinking.
            thinking={"type": "disabled"},
            output_config={"effort": "low"},
        ) as stream:
            async for text in stream.text_stream:
                yield text
            final = await stream.get_final_message()
            if final.stop_reason == "refusal":
                raise CloudUnavailable("Claude declined")
    except anthropic.APIConnectionError as exc:
        raise CloudUnavailable("no connection to Claude") from exc
    except anthropic.APIStatusError as exc:
        raise CloudUnavailable(f"Claude returned {exc.status_code}") from exc
