from typing import List, Literal, Optional
from pydantic import BaseModel, Field

SubjectCode = Literal["SEPM", "CN", "UNIX", "NONE"]
ActiveSubjectFilter = Literal["ALL", "SEPM", "CN", "UNIX"]


class HealthResponse(BaseModel):
    status: str
    api_key_configured: bool
    model: str
    subjects: List[str]


class RelevanceResult(BaseModel):
    is_relevant: bool = Field(
        description="True only if the content clearly belongs to SEPM, CN, or UNIX."
    )
    detected_subject: SubjectCode = Field(
        description="One of SEPM, CN, UNIX, or NONE if unrelated."
    )
    reason: str = Field(
        description="Short, clear explanation of why the content was accepted or rejected."
    )


class UploadResponse(BaseModel):
    accepted: bool
    detected_subject: SubjectCode
    reason: str
    attachment_id: Optional[str] = None
    filename: str
    mime_type: str
    is_image: bool = False
    is_raw_pdf: bool = False
    char_count: int = 0
    preview: str = ""


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    session_id: str = Field(..., min_length=1, max_length=128)
    message: str = Field(..., min_length=1, max_length=16000)
    subject_filter: ActiveSubjectFilter = "ALL"
    attachment_ids: List[str] = Field(default_factory=list)
    history: List[HistoryMessage] = Field(default_factory=list)


class ChatResponse(BaseModel):
    reply: str
    interaction_id: Optional[str] = None
