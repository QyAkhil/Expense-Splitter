"""Email delivery through Gmail SMTP."""

import os
import smtplib
import ssl
from email.message import EmailMessage

from fastapi import HTTPException


def send_verification_email(email: str, code: str, purpose: str = "signup") -> None:
    """Send a signup or password-reset code using a Gmail app password."""
    sender_email = os.getenv("GMAIL_ADDRESS")
    app_password = os.getenv("GMAIL_APP_PASSWORD")
    if not sender_email or not app_password:
        raise HTTPException(
            status_code=503,
            detail="Email verification is not configured. Please try again later.",
        )

    is_password_reset = purpose == "password_reset"
    action = "reset your password" if is_password_reset else "verify your email"
    message = EmailMessage()
    message["Subject"] = (
        "Your HostelSplit password reset code"
        if is_password_reset
        else "Your HostelSplit verification code"
    )
    message["From"] = f"HostelSplit <{sender_email}>"
    message["To"] = email
    message.set_content(
        f"Use this code to {action}: {code}. It expires in 10 minutes."
    )
    message.add_alternative(
        f"<p>Use this code to {action}: <strong>{code}</strong>.</p>"
        "<p>It expires in 10 minutes.</p>",
        subtype="html",
    )

    try:
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=10) as smtp:
            smtp.ehlo()
            smtp.starttls(context=ssl.create_default_context())
            smtp.ehlo()
            smtp.login(sender_email, app_password)
            smtp.send_message(message)
    except (smtplib.SMTPException, OSError, TimeoutError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not send verification email. Check the email sender configuration.",
        ) from exc
