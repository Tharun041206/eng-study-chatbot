from typing import Any, Iterator, List

from google import genai

from app.config import Settings
from app.schemas import ChatRequest, RelevanceResult
from app.services.document_parser import (
    ParsedFile,
    build_relevance_sample,
    retrieve_relevant_chunks,
)
from app.services.prompts import (
    RELEVANCE_CLASSIFIER_PROMPT,
    SYSTEM_INSTRUCTION,
)
from app.session_store import StoredAttachment

MAX_HISTORY_TURNS = 12
TOP_CHUNKS_PER_DOC = 8


class GeminiServiceError(Exception):
    """Raised when Gemini API is misconfigured or fails."""


def _create_client(settings: Settings) -> genai.Client:
    if not settings.api_key_configured:
        raise GeminiServiceError(
            "GEMINI_API_KEY is missing. Please add it to backend/.env and restart the server."
        )
    return genai.Client(api_key=settings.gemini_api_key)


def classify_uploaded_content(
    settings: Settings, parsed: ParsedFile
) -> RelevanceResult:
    """Verify via Gemini structured JSON output whether an uploaded file/image belongs to SEPM, CN, or UNIX."""
    client = _create_client(settings)

    parts: List[dict[str, Any]] = [
        {
            "type": "text",
            "text": (
                f"{RELEVANCE_CLASSIFIER_PROMPT}\n\n"
                f"Filename: {parsed.filename}\n"
                f"MIME type: {parsed.mime_type}"
            ),
        }
    ]

    if parsed.is_image and parsed.raw_bytes_b64:
        parts.append(
            {
                "type": "image",
                "data": parsed.raw_bytes_b64,
                "mime_type": parsed.mime_type,
            }
        )
    elif parsed.is_raw_pdf and parsed.raw_bytes_b64:
        parts.append(
            {
                "type": "document",
                "data": parsed.raw_bytes_b64,
                "mime_type": parsed.mime_type,
            }
        )
    else:
        sampled_text = build_relevance_sample(parsed)
        parts.append(
            {
                "type": "text",
                "text": sampled_text,
            }
        )

    try:
        interaction = client.interactions.create(
            model=settings.gemini_model,
            input=parts,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": RelevanceResult.model_json_schema(),
            },
            store=False,
        )
    except Exception as exc:
        raise GeminiServiceError(f"Gemini classification failed: {exc}") from exc

    raw_json = (interaction.output_text or "").strip()
    if not raw_json:
        raise GeminiServiceError("Gemini returned an empty classification response.")

    try:
        return RelevanceResult.model_validate_json(raw_json)
    except Exception as exc:
        raise GeminiServiceError(
            f"Could not parse Gemini classification JSON: {exc}"
        ) from exc


def _build_system_instruction(subject_filter: str) -> str:
    if subject_filter in ("SEPM", "CN", "UNIX"):
        return (
            f"{SYSTEM_INSTRUCTION}\n\n"
            f"ACTIVE SUBJECT FOCUS: The user currently selected the **{subject_filter}** filter badge. "
            f"Prioritize {subject_filter} context when the question is ambiguous, while still allowing valid questions in SEPM, CN, UNIX, or verified attachments."
        )
    return SYSTEM_INSTRUCTION


def _build_chat_input(
    req: ChatRequest, attachments: List[StoredAttachment]
) -> List[dict[str, Any]]:
    parts: List[dict[str, Any]] = []

    if attachments:
        parts.append(
            {
                "type": "text",
                "text": "=== VERIFIED STUDY MATERIALS IN THIS SESSION ===",
            }
        )
        for att in attachments:
            if att.is_image and att.raw_bytes_b64:
                parts.append(
                    {
                        "type": "text",
                        "text": f"[Attached Image: {att.filename} | Verified Subject: {att.detected_subject}]",
                    }
                )
                parts.append(
                    {
                        "type": "image",
                        "data": att.raw_bytes_b64,
                        "mime_type": att.mime_type,
                    }
                )
            elif att.is_raw_pdf and att.raw_bytes_b64:
                parts.append(
                    {
                        "type": "text",
                        "text": f"[Attached Document: {att.filename} | Verified Subject: {att.detected_subject}]",
                    }
                )
                parts.append(
                    {
                        "type": "document",
                        "data": att.raw_bytes_b64,
                        "mime_type": att.mime_type,
                    }
                )
            elif att.chunks or att.extracted_text:
                chunks_source = att.chunks if att.chunks else [att.extracted_text[:40000]]
                relevant = retrieve_relevant_chunks(
                    chunks_source, req.message, top_k=TOP_CHUNKS_PER_DOC
                )
                formatted_chunks = "\n\n".join(
                    f"[Chunk {idx + 1}/{len(chunks_source)}]\n{chunk}"
                    for idx, chunk in relevant
                )
                parts.append(
                    {
                        "type": "text",
                        "text": (
                            f"[Attached Document: {att.filename} | Verified Subject: {att.detected_subject} | "
                            f"Showing {len(relevant)} of {len(chunks_source)} relevant excerpts]\n"
                            f"{formatted_chunks}"
                        ),
                    }
                )

    recent_history = req.history[-MAX_HISTORY_TURNS:]
    if recent_history:
        history_lines = []
        for msg in recent_history:
            speaker = "Student" if msg.role == "user" else "Assistant"
            history_lines.append(f"{speaker}: {msg.content}")
        parts.append(
            {
                "type": "text",
                "text": "=== CONVERSATION HISTORY ===\n" + "\n\n".join(history_lines),
            }
        )

    parts.append(
        {
            "type": "text",
            "text": f"=== CURRENT STUDENT MESSAGE ===\n{req.message}",
        }
    )
    return parts


def stream_chat_reply(
    settings: Settings, req: ChatRequest, attachments: List[StoredAttachment]
) -> Iterator[str]:
    """Stream text chunks from Gemini Interactions API."""
    client = _create_client(settings)
    input_parts = _build_chat_input(req, attachments)
    system_instruction = _build_system_instruction(req.subject_filter)

    try:
        stream = client.interactions.create(
            model=settings.gemini_model,
            input=input_parts,
            system_instruction=system_instruction,
            stream=True,
            store=False,
        )
        for event in stream:
            if getattr(event, "event_type", None) == "step.delta":
                delta = getattr(event, "delta", None)
                if delta is not None and getattr(delta, "type", None) == "text":
                    text_chunk = getattr(delta, "text", None)
                    if text_chunk:
                        yield text_chunk
    except Exception as exc:
        raise GeminiServiceError(f"Gemini streaming failed: {exc}") from exc


def generate_chat_reply(
    settings: Settings, req: ChatRequest, attachments: List[StoredAttachment]
) -> tuple[str, str | None]:
    """Non-streaming chat completion via Gemini Interactions API."""
    client = _create_client(settings)
    input_parts = _build_chat_input(req, attachments)
    system_instruction = _build_system_instruction(req.subject_filter)

    try:
        interaction = client.interactions.create(
            model=settings.gemini_model,
            input=input_parts,
            system_instruction=system_instruction,
            store=False,
        )
        return (interaction.output_text or "").strip(), getattr(interaction, "id", None)
    except Exception as exc:
        raise GeminiServiceError(f"Gemini chat failed: {exc}") from exc
