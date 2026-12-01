from fastapi import APIRouter

from app.config import get_settings
from app.schemas import HealthResponse

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    get_settings.cache_clear()
    settings = get_settings()
    return HealthResponse(
        status="ok",
        api_key_configured=settings.api_key_configured,
        model=settings.gemini_model,
        subjects=["SEPM", "CN", "UNIX"],
    )
