from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

from email_service import send_verification_email


def test_sends_verification_code_through_gmail_smtp(monkeypatch):
    monkeypatch.setenv("GMAIL_ADDRESS", "sender@gmail.com")
    monkeypatch.setenv("GMAIL_APP_PASSWORD", "test-app-password")
    smtp = MagicMock()

    with patch("email_service.smtplib.SMTP") as smtp_factory:
        smtp_factory.return_value.__enter__.return_value = smtp

        send_verification_email("student@iitr.ac.in", "123456")

    smtp_factory.assert_called_once_with("smtp.gmail.com", 587, timeout=10)
    smtp.starttls.assert_called_once()
    smtp.login.assert_called_once_with("sender@gmail.com", "test-app-password")
    sent_message = smtp.send_message.call_args.args[0]
    assert sent_message["To"] == "student@iitr.ac.in"
    assert sent_message["From"] == "HostelSplit <sender@gmail.com>"
    assert "verification code" in sent_message["Subject"]
    assert "123456" in sent_message.get_body(preferencelist=("plain",)).get_content()


def test_sends_password_reset_email_subject(monkeypatch):
    monkeypatch.setenv("GMAIL_ADDRESS", "sender@gmail.com")
    monkeypatch.setenv("GMAIL_APP_PASSWORD", "test-app-password")
    smtp = MagicMock()

    with patch("email_service.smtplib.SMTP") as smtp_factory:
        smtp_factory.return_value.__enter__.return_value = smtp

        send_verification_email("student@iitr.ac.in", "654321", "password_reset")

    sent_message = smtp.send_message.call_args.args[0]
    assert "password reset code" in sent_message["Subject"]
    assert "reset your password" in sent_message.get_body(preferencelist=("plain",)).get_content()


def test_requires_gmail_credentials(monkeypatch):
    monkeypatch.delenv("GMAIL_ADDRESS", raising=False)
    monkeypatch.delenv("GMAIL_APP_PASSWORD", raising=False)

    with pytest.raises(HTTPException) as exc:
        send_verification_email("student@iitr.ac.in", "123456")

    assert exc.value.status_code == 503
