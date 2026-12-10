import smtplib
from email.message import EmailMessage

from app.config import get_settings


def send_account_email(to_email: str, subject: str, body: str) -> None:
    settings = get_settings()
    if not settings.email_configured:
        raise RuntimeError("Email delivery is not configured.")
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings.smtp_from_email
    message["To"] = to_email
    message.set_content(body)
    smtp_client = smtplib.SMTP_SSL if settings.smtp_use_ssl else smtplib.SMTP
    with smtp_client(settings.smtp_host, settings.smtp_port, timeout=12) as client:
        if settings.smtp_use_tls and not settings.smtp_use_ssl:
            client.starttls()
        if settings.smtp_username:
            client.login(settings.smtp_username, settings.smtp_password)
        client.send_message(message)
