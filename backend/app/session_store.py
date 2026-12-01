from dataclasses import dataclass, field
from threading import Lock
from typing import Dict, List, Optional


@dataclass
class StoredAttachment:
    attachment_id: str
    filename: str
    mime_type: str
    detected_subject: str
    reason: str
    extracted_text: str = ""
    chunks: List[str] = field(default_factory=list)
    raw_bytes_b64: Optional[str] = None
    is_image: bool = False
    is_raw_pdf: bool = False


@dataclass
class SessionData:
    session_id: str
    attachments: Dict[str, StoredAttachment] = field(default_factory=dict)
    last_interaction_id: Optional[str] = None


class SessionStore:
    """Thread-safe in-memory store for verified attachments and session state."""

    def __init__(self) -> None:
        self._sessions: Dict[str, SessionData] = {}
        self._lock = Lock()

    def get_or_create(self, session_id: str) -> SessionData:
        with self._lock:
            if session_id not in self._sessions:
                self._sessions[session_id] = SessionData(session_id=session_id)
            return self._sessions[session_id]

    def add_attachment(self, session_id: str, attachment: StoredAttachment) -> None:
        with self._lock:
            session = self._sessions.setdefault(
                session_id, SessionData(session_id=session_id)
            )
            session.attachments[attachment.attachment_id] = attachment

    def remove_attachment(self, session_id: str, attachment_id: str) -> bool:
        with self._lock:
            session = self._sessions.get(session_id)
            if not session or attachment_id not in session.attachments:
                return False
            del session.attachments[attachment_id]
            return True

    def get_attachments(
        self, session_id: str, attachment_ids: Optional[List[str]] = None
    ) -> List[StoredAttachment]:
        with self._lock:
            session = self._sessions.get(session_id)
            if not session:
                return []
            if attachment_ids:
                return [
                    session.attachments[aid]
                    for aid in attachment_ids
                    if aid in session.attachments
                ]
            return list(session.attachments.values())

    def clear_session(self, session_id: str) -> bool:
        with self._lock:
            return self._sessions.pop(session_id, None) is not None


session_store = SessionStore()
