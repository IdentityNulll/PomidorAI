"""Chat endpoints: talk to the local assistant about a scan, or in general.

Replies stream as plain text, chunk by chunk, so the first words appear
while a CPU-bound model is still writing the rest.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from . import assistant, db
from .scans import owned_scan

logger = logging.getLogger(__name__)

router = APIRouter()

# The reply is saved after the stream ends, by which point the request's own
# database session may already be closed. A separate factory avoids relying
# on that ordering; tests point it at their throwaway database.
session_factory = db.SessionLocal

UNAVAILABLE = (
    "Suhbat yordamchisi hozir ishlamayapti. Kompyuterda Ollama ishga "
    "tushirilganini tekshiring."
)
FAILED = "Javob berishda xatolik yuz berdi. Qayta urinib ko'ring."


class ChatTurn(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=4000)


class ScanChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class FreeChatRequest(BaseModel):
    messages: list[ChatTurn] = Field(min_length=1, max_length=40)


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _stream(messages: list[dict], on_done=None) -> StreamingResponse:
    """Stream the model's reply; call on_done with the full text at the end."""

    async def body():
        parts: list[str] = []
        try:
            async for text in assistant.stream_reply(messages):
                parts.append(text)
                yield text
        except assistant.AssistantUnavailable as exc:
            logger.warning("assistant unavailable: %s", exc)
            if not parts:
                yield UNAVAILABLE
            return
        except Exception:
            logger.exception("assistant failed")
            if not parts:
                yield FAILED
            return
        if on_done and parts:
            on_done("".join(parts))

    return StreamingResponse(
        body(),
        media_type="text/plain; charset=utf-8",
        # Stop proxies (and Cloudflare's tunnel) from buffering the stream.
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/api/chat/status")
async def chat_status():
    return await assistant.status()


@router.get("/api/scans/{scan_id}/chat")
def chat_history(scan_id: str, request: Request, database: Session = Depends(db.get_db)):
    owned_scan(scan_id, request, database)
    rows = (
        database.query(db.ChatMessage)
        .filter_by(scan_id=scan_id)
        .order_by(db.ChatMessage.created_at, db.ChatMessage.id)
        .all()
    )
    return [{"role": r.role, "content": r.content} for r in rows]


@router.post("/api/scans/{scan_id}/chat")
def chat_about_scan(
    scan_id: str,
    body: ScanChatRequest,
    request: Request,
    database: Session = Depends(db.get_db),
):
    scan = owned_scan(scan_id, request, database)
    history = [
        {"role": r.role, "content": r.content}
        for r in database.query(db.ChatMessage)
        .filter_by(scan_id=scan_id)
        .order_by(db.ChatMessage.created_at, db.ChatMessage.id)
        .all()
    ]
    question = body.message.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Savol bo'sh")

    database.add(db.ChatMessage(
        id=db.new_id(), scan_id=scan_id, role="user", content=question, created_at=_now(),
    ))
    database.commit()

    messages = assistant.build_messages(
        json.loads(scan.result), [*history, {"role": "user", "content": question}]
    )

    def save(reply: str) -> None:
        with session_factory() as session:
            session.add(db.ChatMessage(
                id=db.new_id(), scan_id=scan_id, role="assistant",
                content=reply, created_at=_now(),
            ))
            session.commit()

    return _stream(messages, on_done=save)


@router.post("/api/chat")
def free_chat(body: FreeChatRequest):
    """General farming questions, not tied to a scan. Nothing is stored."""
    if body.messages[-1].role != "user":
        raise HTTPException(status_code=400, detail="Oxirgi xabar savol bo'lishi kerak")
    return _stream(assistant.build_messages(None, [m.model_dump() for m in body.messages]))


def delete_for_scans(database: Session, scan_ids: list[str]) -> None:
    """Called when scans are deleted, so their conversations go with them."""
    if scan_ids:
        database.query(db.ChatMessage).filter(
            db.ChatMessage.scan_id.in_(scan_ids)
        ).delete(synchronize_session=False)
