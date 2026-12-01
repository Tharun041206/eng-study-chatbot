from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import chat, health, upload

settings = get_settings()

app = FastAPI(
    title="Engineering Study Chatbot API (SEPM, CN & UNIX)",
    version="1.0.0",
    description="Gemini-powered study assistant strictly scoped to SEPM, CN, and UNIX.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.frontend_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(upload.router)
app.include_router(chat.router)


@app.get("/")
def root() -> dict:
    return {
        "name": "Engineering Study Chatbot API",
        "subjects": ["SEPM", "CN", "UNIX"],
        "health": "/api/health",
    }
