from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.config import get_settings
from app.migrations import upgrade_schema
from app import models  # noqa: F401

settings = get_settings()
if settings.environment.lower() == "production":
    if len(settings.session_secret) < 32 or settings.session_secret in {
        "local-development-secret-change-before-deploying", "replace-with-a-long-random-secret"
    }:
        raise RuntimeError("Set a private SESSION_SECRET of at least 32 characters before production startup.")
    if not settings.session_cookie_secure:
        raise RuntimeError("Set SESSION_COOKIE_SECURE=true when running in production over HTTPS.")
    if not settings.email_configured:
        raise RuntimeError("Configure SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD, and SMTP_FROM_EMAIL for verification and password recovery before production startup.")
    if not settings.auth_rate_limit_enabled:
        raise RuntimeError("Enable AUTH_RATE_LIMIT_ENABLED before production startup.")


@asynccontextmanager
async def lifespan(_: FastAPI):
    upgrade_schema()
    yield


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)
cors_origins = [settings.frontend_origin]
if settings.environment != "production":
    cors_origins.extend(["http://localhost:5173", "http://localhost:5174"])
app.add_middleware(CORSMiddleware, allow_origins=list(set(cors_origins)), allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(router, prefix=settings.api_prefix)


@app.get("/")
def root():
    return {"name": settings.app_name, "docs": "/docs", "health": f"{settings.api_prefix}/health"}
