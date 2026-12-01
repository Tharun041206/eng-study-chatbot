import base64
import io
import mimetypes
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional, Tuple

from docx import Document as DocxDocument
from PIL import Image
from pptx import Presentation
from pypdf import PdfReader
import pdfplumber

ALLOWED_EXTENSIONS = {
    ".pdf",
    ".pptx",
    ".ppt",
    ".docx",
    ".doc",
    ".txt",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
}

IMAGE_MIME_MAP = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}

MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024  # 100 MB (104,857,600 bytes)
MAX_INLINE_MULTIMODAL_BYTES = 15 * 1024 * 1024  # Safe inline payload cap for scanned PDFs/legacy docs
CHUNK_SIZE = 1800
CHUNK_OVERLAP = 250

_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
    "what", "when", "where", "which", "who", "whom", "how", "why", "can", "could",
    "would", "should", "will", "have", "has", "had", "into", "about", "explain",
    "describe", "please", "tell", "give", "using", "used", "use", "does", "did",
    "not", "but", "you", "your", "our", "their", "its", "than", "then", "also",
    "such", "more", "most", "some", "any", "all", "one", "two", "three", "based",
}


@dataclass
class ParsedFile:
    filename: str
    extension: str
    mime_type: str
    title_metadata: str = ""
    extracted_text: str = ""
    chunks: List[str] = field(default_factory=list)
    raw_bytes_b64: Optional[str] = None
    is_image: bool = False
    is_raw_pdf: bool = False


class DocumentParseError(Exception):
    """Raised when an uploaded file cannot be parsed or is unsupported."""


def _extract_pdf_text_and_meta(file_path: Path) -> Tuple[str, str]:
    """Extract text and title metadata from a PDF file on disk."""
    chunks: List[str] = []
    meta_parts: List[str] = []

    try:
        reader = PdfReader(str(file_path))
        if reader.metadata:
            for key in ("/Title", "/Subject", "/Author"):
                val = reader.metadata.get(key)
                if val:
                    meta_parts.append(f"{key.lstrip('/')}: {str(val).strip()}")
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                chunks.append(f"--- Page {idx} ---\n{text}")
    except Exception:
        chunks = []

    joined = "\n\n".join(chunks).strip()
    meta_str = " | ".join(meta_parts)
    if len(joined) >= 40:
        return joined, meta_str

    plumber_chunks: List[str] = []
    try:
        with pdfplumber.open(str(file_path)) as pdf:
            for idx, page in enumerate(pdf.pages, start=1):
                text = (page.extract_text() or "").strip()
                if text:
                    plumber_chunks.append(f"--- Page {idx} ---\n{text}")
    except Exception:
        plumber_chunks = []

    plumber_joined = "\n\n".join(plumber_chunks).strip()
    best_text = plumber_joined if len(plumber_joined) > len(joined) else joined
    return best_text, meta_str


def _extract_pptx_text(file_path: Path) -> str:
    """Extract slide text, tables, and speaker notes from a PPTX file on disk."""
    prs = Presentation(str(file_path))
    slides_out: List[str] = []

    for idx, slide in enumerate(prs.slides, start=1):
        parts: List[str] = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                txt = "\n".join(
                    p.text.strip() for p in shape.text_frame.paragraphs if p.text.strip()
                )
                if txt:
                    parts.append(txt)
            if shape.has_table:
                table_rows: List[str] = []
                for row in shape.table.rows:
                    cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
                    if any(cells):
                        table_rows.append(" | ".join(cells))
                if table_rows:
                    parts.append("\n".join(table_rows))

        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                parts.append(f"[Speaker Notes]: {notes}")

        if parts:
            slides_out.append(f"--- Slide {idx} ---\n" + "\n".join(parts))

    return "\n\n".join(slides_out).strip()


def _extract_docx_text(file_path: Path) -> str:
    """Extract paragraphs and tables from a DOCX file on disk."""
    doc = DocxDocument(str(file_path))
    blocks: List[str] = []

    for para in doc.paragraphs:
        text = para.text.strip()
        if text:
            blocks.append(text)

    for table in doc.tables:
        rows_out: List[str] = []
        for row in table.rows:
            cells = [cell.text.strip().replace("\n", " ") for cell in row.cells]
            if any(cells):
                rows_out.append(" | ".join(cells))
        if rows_out:
            blocks.append("\n".join(rows_out))

    return "\n\n".join(blocks).strip()


def _prepare_image_from_path(file_path: Path, ext: str) -> Tuple[str, str]:
    """Validate and resize/compress an image on disk (max 2048px) before sending to Gemini Vision."""
    try:
        with Image.open(str(file_path)) as img:
            img.verify()
        with Image.open(str(file_path)) as img:
            max_dim = 2048
            target_fmt = "PNG" if ext == ".png" else "WEBP" if ext == ".webp" else "JPEG"
            needs_resize = max(img.size) > max_dim
            if needs_resize:
                img.thumbnail((max_dim, max_dim))

            buf = io.BytesIO()
            if target_fmt == "JPEG":
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                img.save(buf, format="JPEG", quality=88, optimize=True)
            elif target_fmt == "WEBP":
                img.save(buf, format="WEBP", quality=88)
            else:
                img.save(buf, format="PNG", optimize=True)
            encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception as exc:
        raise DocumentParseError(f"Invalid or corrupted image file: {exc}") from exc

    mime_type = IMAGE_MIME_MAP.get(ext, "image/jpeg")
    return encoded, mime_type


def chunk_text(
    text: str, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP
) -> List[str]:
    """Split extracted text into overlapping chunks for scalable session retrieval."""
    cleaned = text.strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: List[str] = []
    start = 0
    total_len = len(cleaned)

    while start < total_len:
        end = min(start + chunk_size, total_len)
        if end < total_len:
            # Prefer breaking near paragraph or sentence boundaries
            split_at = cleaned.rfind("\n\n", start + chunk_size // 2, end)
            if split_at == -1:
                split_at = cleaned.rfind("\n", start + chunk_size // 2, end)
            if split_at == -1:
                split_at = cleaned.rfind(" ", start + chunk_size // 2, end)
            if split_at > start:
                end = split_at

        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= total_len:
            break
        next_start = max(end - overlap, start + 1)
        start = next_start

    return chunks


def build_relevance_sample(parsed: ParsedFile) -> str:
    """Sample title/metadata + beginning, middle, and ending excerpts for fast verification."""
    text = parsed.extracted_text.strip()
    header = f"Filename: {parsed.filename}"
    if parsed.title_metadata:
        header += f"\nMetadata: {parsed.title_metadata}"

    if len(text) <= 7500:
        return f"{header}\n\nExtracted Content:\n{text}"

    first = text[:3000]
    mid_start = max((len(text) // 2) - 1000, 3000)
    middle = text[mid_start : mid_start + 2000]
    ending = text[-2000:]

    return (
        f"{header}\n"
        f"Total Characters: {len(text)}\n\n"
        f"[BEGINNING EXCERPT]\n{first}\n\n"
        f"[MIDDLE EXCERPT]\n{middle}\n\n"
        f"[ENDING EXCERPT]\n{ending}"
    )


def retrieve_relevant_chunks(
    chunks: List[str], query: str, top_k: int = 8
) -> List[Tuple[int, str]]:
    """Return top-k relevant (chunk_index, chunk_text) pairs ordered by document position."""
    if not chunks:
        return []
    if len(chunks) <= top_k:
        return list(enumerate(chunks))

    tokens = [
        t for t in re.findall(r"[a-z0-9_+#.-]{2,}", query.lower()) if t not in _STOPWORDS
    ]
    if not tokens:
        # Generic query (e.g. "summarize"): return beginning, middle, and end spread
        step = max(len(chunks) // top_k, 1)
        picked = sorted(set([0] + list(range(0, len(chunks), step))[: top_k - 1] + [len(chunks) - 1]))[:top_k]
        return [(idx, chunks[idx]) for idx in picked]

    query_counts = Counter(tokens)
    scored: List[Tuple[float, int]] = []
    lower_query = query.lower().strip()

    for idx, chunk in enumerate(chunks):
        lower_chunk = chunk.lower()
        chunk_tokens = re.findall(r"[a-z0-9_+#.-]{2,}", lower_chunk)
        if not chunk_tokens:
            continue
        tf = Counter(chunk_tokens)
        score = 0.0
        unique_hits = 0
        for term, q_weight in query_counts.items():
            hits = tf.get(term, 0)
            if hits > 0:
                unique_hits += 1
                score += (1.0 + min(hits, 5) * 0.4) * q_weight
        # Bonus for matching multiple distinct query terms and exact phrase
        score += unique_hits * 1.5
        if len(lower_query) >= 6 and lower_query in lower_chunk:
            score += 5.0
        scored.append((score, idx))

    scored.sort(key=lambda item: (-item[0], item[1]))
    top_indices = {idx for score, idx in scored[:top_k] if score > 0}

    # Always include chunk 0 if space or if nothing matched strongly
    if len(top_indices) < top_k:
        top_indices.add(0)
    if not top_indices:
        top_indices = set(range(min(top_k, len(chunks))))

    ordered = sorted(top_indices)[:top_k]
    return [(idx, chunks[idx]) for idx in ordered]


def parse_uploaded_file_from_path(
    filename: str,
    file_path: Path,
    file_size: int,
    content_type: Optional[str] = None,
) -> ParsedFile:
    """Parse a streamed file on disk without loading large payloads into memory."""
    if file_size <= 0:
        raise DocumentParseError("Uploaded file is empty.")
    if file_size > MAX_FILE_SIZE_BYTES:
        raise DocumentParseError("File exceeds 100MB limit.")

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise DocumentParseError(
            f"Unsupported file type '{ext or 'unknown'}'. Supported formats: "
            ".pdf, .pptx, .ppt, .docx, .doc, .txt, .png, .jpg, .jpeg, .webp."
        )

    guessed_mime = (
        content_type
        or mimetypes.guess_type(filename)[0]
        or "application/octet-stream"
    )

    if ext in IMAGE_MIME_MAP:
        b64, img_mime = _prepare_image_from_path(file_path, ext)
        return ParsedFile(
            filename=filename,
            extension=ext,
            mime_type=img_mime,
            raw_bytes_b64=b64,
            is_image=True,
        )

    if ext == ".txt":
        try:
            text = file_path.read_text(encoding="utf-8").strip()
        except UnicodeDecodeError:
            text = file_path.read_text(encoding="latin-1", errors="replace").strip()
        if not text:
            raise DocumentParseError("The text file appears to be empty.")
        return ParsedFile(
            filename=filename,
            extension=ext,
            mime_type="text/plain",
            extracted_text=text,
            chunks=chunk_text(text),
        )

    if ext == ".pdf":
        text, meta = _extract_pdf_text_and_meta(file_path)
        if len(text) >= 40:
            return ParsedFile(
                filename=filename,
                extension=ext,
                mime_type="application/pdf",
                title_metadata=meta,
                extracted_text=text,
                chunks=chunk_text(text),
            )
        if file_size <= MAX_INLINE_MULTIMODAL_BYTES:
            return ParsedFile(
                filename=filename,
                extension=ext,
                mime_type="application/pdf",
                title_metadata=meta,
                extracted_text=text,
                raw_bytes_b64=base64.b64encode(file_path.read_bytes()).decode("ascii"),
                is_raw_pdf=True,
            )
        raise DocumentParseError(
            "This scanned PDF (>15 MB) contains no extractable text. "
            "Please run OCR or upload a text-selectable PDF."
        )

    if ext == ".pptx":
        try:
            text = _extract_pptx_text(file_path)
        except Exception as exc:
            raise DocumentParseError(f"Could not read PowerPoint (.pptx) file: {exc}") from exc
        if not text:
            raise DocumentParseError("No readable text or notes were found in the PowerPoint file.")
        return ParsedFile(
            filename=filename,
            extension=ext,
            mime_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
            extracted_text=text,
            chunks=chunk_text(text),
        )

    if ext == ".docx":
        try:
            text = _extract_docx_text(file_path)
        except Exception as exc:
            raise DocumentParseError(f"Could not read Word (.docx) file: {exc}") from exc
        if not text:
            raise DocumentParseError("No readable text or tables were found in the Word document.")
        return ParsedFile(
            filename=filename,
            extension=ext,
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            extracted_text=text,
            chunks=chunk_text(text),
        )

    # Legacy binary .doc / .ppt
    if file_size > MAX_INLINE_MULTIMODAL_BYTES:
        raise DocumentParseError(
            f"Legacy binary {ext} files over 15 MB cannot be sent inline. "
            "Please save as .docx, .pptx, or .pdf and re-upload."
        )
    legacy_mime = (
        "application/msword"
        if ext == ".doc"
        else "application/vnd.ms-powerpoint"
    )
    return ParsedFile(
        filename=filename,
        extension=ext,
        mime_type=guessed_mime if guessed_mime != "application/octet-stream" else legacy_mime,
        raw_bytes_b64=base64.b64encode(file_path.read_bytes()).decode("ascii"),
        is_raw_pdf=True,
    )
