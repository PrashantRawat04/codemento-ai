import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Optional

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import User

SESSION_COOKIE = "codemento_session"
SESSION_SECONDS = 60 * 60 * 24 * 14


def _b64(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    iterations = 600_000
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations, dklen=32)
    return f"pbkdf2_sha256${iterations}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algorithm, iterations_text, salt_text, digest_text = stored.split("$", 3)
        if algorithm != "pbkdf2_sha256":
            return False
        iterations = int(iterations_text)
        if not 100_000 <= iterations <= 2_000_000:
            return False
        salt = base64.urlsafe_b64decode(salt_text + "=" * (-len(salt_text) % 4))
        expected = base64.urlsafe_b64decode(digest_text + "=" * (-len(digest_text) % 4))
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations, dklen=len(expected))
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def create_session(user_id: int, session_version: int = 0) -> str:
    settings = get_settings()
    payload = _b64(json.dumps({"sub": user_id, "ver": session_version, "exp": int(time.time()) + SESSION_SECONDS}, separators=(",", ":")).encode())
    signed = f"v1.{payload}"
    signature = _b64(hmac.new(settings.session_secret.encode(), signed.encode(), hashlib.sha256).digest())
    return f"{signed}.{signature}"


def set_session_cookie(response: Response, user: User) -> None:
    settings = get_settings()
    response.set_cookie(
        key=SESSION_COOKIE,
        value=create_session(user.id, user.session_version),
        max_age=SESSION_SECONDS,
        httponly=True,
        secure=settings.session_cookie_secure,
        samesite="lax",
        path="/",
    )


def _session_identity(token: str) -> Optional[tuple]:
    try:
        version, payload, signature = token.split(".", 2)
        if version != "v1":
            return None
        signed = f"{version}.{payload}"
        settings = get_settings()
        expected = _b64(hmac.new(settings.session_secret.encode(), signed.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            return None
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if int(data.get("exp", 0)) <= int(time.time()):
            return None
        user_id = int(data.get("sub", 0))
        version = int(data.get("ver", 0))
        return (user_id, version) if user_id > 0 and version >= 0 else None
    except (ValueError, TypeError, json.JSONDecodeError):
        return None


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(SESSION_COOKIE, "")
    identity = _session_identity(token)
    user = db.get(User, identity[0]) if identity else None
    if not user or user.session_version != identity[1]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Please sign in to continue.")
    return user
