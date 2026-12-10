"""Vercel ASGI entrypoint for the CodeMento FastAPI application."""

from app.main import app

__all__ = ["app"]
