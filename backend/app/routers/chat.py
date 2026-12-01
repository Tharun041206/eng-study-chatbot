import json
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.config import get_settings
from app.schemas import ChatRequest, ChatResponse
from app.services.gemini_service import (
    GeminiServiceError,
    generate_chat_reply,
    stream_chat_reply,
)
from app.session_store import session_store

router = APIRouter(prefix="/api", tags=["chat"])


@router.post("/chat/stream")
def chat_stream(req: ChatRequest) -> StreamingResponse:
    get_settings.cache_clear()
    settings = get_settings()

    if not settings.api_key_configured:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is missing. Please add it to backend/.env and restart the backend.",
        )

    attachments = session_store.get_attachments(
        req.session_id, req.attachment_ids if req.attachment_ids else None
    )

    def event_generator():
        try:
            for chunk in stream_chat_reply(settings, req, attachments):
                payload = json.dumps({"type": "delta", "text": chunk})
                yield f"data: {payload}\n\n"
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
        except GeminiServiceError as exc:
            err_payload = json.dumps({"type": "error", "message": str(exc)})
            yield f"data: {err_payload}\n\n"
        except Exception as exc:
            err_payload = json.dumps({"type": "error", "message": f"Unexpected error: {exc}"})
            yield f"data: {err_payload}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/chat", response_model=ChatResponse)
def chat_sync(req: ChatRequest) -> ChatResponse:
    get_settings.cache_clear()
    settings = get_settings()

    if not settings.api_key_configured:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is missing. Please add it to backend/.env and restart the backend.",
        )

    attachments = session_store.get_attachments(
        req.session_id, req.attachment_ids if req.attachment_ids else None
    )

    try:
        reply, interaction_id = generate_chat_reply(settings, req, attachments)
    except GeminiServiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return ChatResponse(reply=reply, interaction_id=interaction_id)


@router.delete("/sessions/{session_id}")
def clear_session(session_id: str) -> dict:
    cleared = session_store.clear_session(session_id)
    return {"cleared": cleared}
