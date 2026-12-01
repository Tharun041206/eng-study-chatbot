from pathlib import Path
import tempfile
import uuid

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.config import get_settings
from app.schemas import UploadResponse
from app.services.document_parser import (
    ALLOWED_EXTENSIONS,
    DocumentParseError,
    MAX_FILE_SIZE_BYTES,
    parse_uploaded_file_from_path,
)
from app.services.gemini_service import GeminiServiceError, classify_uploaded_content
from app.session_store import StoredAttachment, session_store

router = APIRouter(prefix="/api", tags=["upload"])

STREAM_CHUNK_BYTES = 1024 * 1024  # 1 MB


@router.post("/upload", response_model=UploadResponse)
async def upload_study_material(
    file: UploadFile = File(...),
    session_id: str = Form(...),
    source: str = Form("file"),
) -> UploadResponse:
    get_settings.cache_clear()
    settings = get_settings()

    if not settings.api_key_configured:
        raise HTTPException(
            status_code=503,
            detail="GEMINI_API_KEY is missing. Please add it to backend/.env before uploading files.",
        )

    filename = file.filename or ("camera-capture.jpg" if source == "camera" else "upload")
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Unsupported file type '{ext or 'unknown'}'. Supported formats: "
                ".pdf, .pptx, .ppt, .docx, .doc, .txt, .png, .jpg, .jpeg, .webp."
            ),
        )

    tmp_path: Path | None = None
    total_bytes = 0

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            tmp_path = Path(tmp.name)
            while chunk := await file.read(STREAM_CHUNK_BYTES):
                total_bytes += len(chunk)
                if total_bytes > MAX_FILE_SIZE_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail="File exceeds 100MB limit",
                    )
                tmp.write(chunk)

        try:
            parsed = parse_uploaded_file_from_path(
                filename=filename,
                file_path=tmp_path,
                file_size=total_bytes,
                content_type=file.content_type,
            )
        except DocumentParseError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        await file.close()
        if tmp_path is not None:
            try:
                tmp_path.unlink(missing_ok=True)
            except OSError:
                pass

    try:
        verdict = classify_uploaded_content(settings, parsed)
    except GeminiServiceError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    is_relevant = verdict.is_relevant and verdict.detected_subject in ("SEPM", "CN", "UNIX")
    if not is_relevant:
        return UploadResponse(
            accepted=False,
            detected_subject="NONE",
            reason=(
                f"This {'photo' if source == 'camera' else 'file'} does not appear to relate to "
                "SEPM, CN, or UNIX, so it was not added to your study session. "
                f"({verdict.reason})"
            ),
            attachment_id=None,
            filename=parsed.filename,
            mime_type=parsed.mime_type,
            is_image=parsed.is_image,
            is_raw_pdf=parsed.is_raw_pdf,
            char_count=len(parsed.extracted_text),
            preview="",
        )

    attachment_id = uuid.uuid4().hex[:12]
    attachment = StoredAttachment(
        attachment_id=attachment_id,
        filename=parsed.filename,
        mime_type=parsed.mime_type,
        detected_subject=verdict.detected_subject,
        reason=verdict.reason,
        extracted_text=parsed.extracted_text,
        chunks=parsed.chunks,
        raw_bytes_b64=parsed.raw_bytes_b64,
        is_image=parsed.is_image,
        is_raw_pdf=parsed.is_raw_pdf,
    )
    session_store.add_attachment(session_id, attachment)

    preview_text = (
        parsed.extracted_text[:220].replace("\n", " ").strip()
        if parsed.extracted_text
        else f"Multimodal {'image' if parsed.is_image else 'document'} ready for Q&A"
    )

    return UploadResponse(
        accepted=True,
        detected_subject=verdict.detected_subject,
        reason=verdict.reason,
        attachment_id=attachment_id,
        filename=parsed.filename,
        mime_type=parsed.mime_type,
        is_image=parsed.is_image,
        is_raw_pdf=parsed.is_raw_pdf,
        char_count=len(parsed.extracted_text),
        preview=preview_text,
    )


@router.delete("/sessions/{session_id}/attachments/{attachment_id}")
def remove_attachment(session_id: str, attachment_id: str) -> dict:
    removed = session_store.remove_attachment(session_id, attachment_id)
    return {"removed": removed}
