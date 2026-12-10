import hashlib
import hmac
import time

from fastapi import HTTPException, Request
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AuthAttempt


def check_auth_rate_limit(request: Request, db: Session, action: str, email: str, limit: int, window_seconds: int) -> None:
    if not get_settings().auth_rate_limit_enabled:
        return
    now = int(time.time())
    ip_address = request.client.host if request.client else "unknown"
    secret = get_settings().session_secret.encode()
    email_key = hmac.new(secret, email.strip().lower().encode(), hashlib.sha256).hexdigest()
    window_start = now - window_seconds
    attempts = db.scalar(select(func.count()).select_from(AuthAttempt).where(
        AuthAttempt.action == action,
        AuthAttempt.created_at_epoch >= window_start,
        or_(AuthAttempt.ip_address == ip_address, AuthAttempt.email_key == email_key),
    )) or 0
    if attempts >= limit:
        raise HTTPException(status_code=429, detail="Too many attempts. Please wait a little and try again.", headers={"Retry-After": str(window_seconds)})
    db.add(AuthAttempt(action=action, ip_address=ip_address, email_key=email_key, created_at_epoch=now))
    if now % 60 < 5:
        db.execute(delete(AuthAttempt).where(AuthAttempt.created_at_epoch < now - 86_400))
    db.commit()
