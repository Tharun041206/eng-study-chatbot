from functools import lru_cache
import os
from pathlib import Path
from typing import List

from dotenv import dotenv_values
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"


class Settings(BaseModel):
    gemini_api_key: str
    gemini_model: str
    frontend_origins: List[str]

    @property
    def api_key_configured(self) -> bool:
        key = self.gemini_api_key.strip()
        return bool(key) and key != "your_api_key_here"


@lru_cache
def get_settings() -> Settings:
    env_file = dotenv_values(ENV_PATH) if ENV_PATH.exists() else {}

    def _pick(key: str, default: str = "") -> str:
        file_val = (env_file.get(key) or "").strip()
        if file_val:
            return file_val
        return (os.getenv(key) or default).strip()

    raw_origins = _pick(
        "FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    )
    origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
    return Settings(
        gemini_api_key=_pick("GEMINI_API_KEY", ""),
        gemini_model=_pick("GEMINI_MODEL", "gemini-4-hydrogen") or "gemini-4-hydrogen",
        frontend_origins=origins,
    )
