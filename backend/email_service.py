"""Email delivery through the Resend API."""

import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import HTTPException


def send_verification_email(email: str, code: str, purpose: str = "signup") -> None:
    """Send a signup or password-reset code using the configured Resend account."""
    api_key = os.getenv("RESEND_API_KEY")
    from_email = os.getenv("RESEND_FROM_EMAIL")
    if not api_key or not from_email:
        raise HTTPException(
            status_code=503,
            detail="Email verification is not configured. Please try again later.",
        )

    is_password_reset = purpose == "password_reset"
    subject = (
        "Your HostelSplit password reset code"
        if is_password_reset
        else "Your HostelSplit verification code"
    )
    action = "reset your password" if is_password_reset else "verify your email"
    body = json.dumps(
        {
            "from": from_email,
            "to": [email],
            "subject": subject,
            "html": (
                f"<p>Use this code to {action}: "
                f"<strong>{code}</strong>.</p><p>It expires in 10 minutes.</p>"
            ),
        }
    ).encode("utf-8")
    request = Request(
        "https://api.resend.com/emails",
        data=body,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=10) as response:
            if response.status not in (200, 201):
                raise HTTPException(
                    status_code=502,
                    detail="Could not send verification email. Please try again.",
                )
    except (HTTPError, URLError, TimeoutError) as exc:
        raise HTTPException(
            status_code=502,
            detail="Could not send verification email. Please try again.",
        ) from exc
