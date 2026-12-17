"""End-to-end API integration tests for IIT-R Hostel Expense Splitter."""

import os
import sys
from datetime import timedelta

import pytest
import jwt
from fastapi.testclient import TestClient

# Ensure backend directory is importable and use an isolated test SQLite DB
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

TEST_DB_PATH = os.path.join(BACKEND_DIR, "test_hostel_split.db")
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"

import database  # noqa: E402
import main  # noqa: E402
from main import app  # noqa: E402

SENT_VERIFICATION_CODES = {}


@pytest.fixture(autouse=True)
def clean_db(monkeypatch):
    database.Base.metadata.drop_all(bind=database.engine)
    database.Base.metadata.create_all(bind=database.engine)
    SENT_VERIFICATION_CODES.clear()
    monkeypatch.setattr(
        main,
        "send_verification_email",
        lambda email, code, purpose="signup": SENT_VERIFICATION_CODES.__setitem__(email, code),
    )
    yield
    database.Base.metadata.drop_all(bind=database.engine)


def _auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _wrong_code(code: str) -> str:
    return ("1" if code[0] != "1" else "2") + code[1:]


def test_login_session_expires_after_thirty_days():
    token = main.create_access_token(1)
    claims = jwt.decode(token, main.JWT_SECRET, algorithms=["HS256"])
    assert claims["exp"] - claims["iat"] == 30 * 24 * 60 * 60


def _signup(client, name: str, email: str, **extra):
    res = client.post(
        "/api/auth/signup",
        json={"name": name, "email": email, "password": "password123", **extra},
    )
    assert res.status_code == 202
    verify_res = client.post(
        "/api/auth/verify-email",
        json={"email": email, "code": SENT_VERIFICATION_CODES[email]},
    )
    assert verify_res.status_code == 200
    body = verify_res.json()
    return body["token"], body["user"]


def test_signup_requires_email_verification_before_authentication():
    with TestClient(app) as client:
        signup = client.post(
            "/api/auth/signup",
            json={
                "name": "Akhil",
                "email": "akhil-verify@iitr.ac.in",
                "password": "password123",
            },
        )
        assert signup.status_code == 202
        assert signup.json()["verification_required"] is True

        login = client.post(
            "/api/auth/login",
            json={"email": "akhil-verify@iitr.ac.in", "password": "password123"},
        )
        assert login.status_code == 200
        assert login.json()["verification_required"] is True
        assert "token" not in login.json()
        db = database.SessionLocal()
        try:
            unverified_user = db.query(database.User).filter_by(
                email="akhil-verify@iitr.ac.in"
            ).one()
            old_style_token = main.create_access_token(unverified_user.id)
        finally:
            db.close()
        blocked = client.get("/api/auth/me", headers=_auth_header(old_style_token))
        assert blocked.status_code == 401

        bad_code = client.post(
            "/api/auth/verify-email",
            json={
                "email": "akhil-verify@iitr.ac.in",
                "code": _wrong_code(SENT_VERIFICATION_CODES["akhil-verify@iitr.ac.in"]),
            },
        )
        assert bad_code.status_code == 400

        verified = client.post(
            "/api/auth/verify-email",
            json={
                "email": "akhil-verify@iitr.ac.in",
                "code": SENT_VERIFICATION_CODES["akhil-verify@iitr.ac.in"],
            },
        )
        assert verified.status_code == 200
        assert verified.json()["user"]["email"] == "akhil-verify@iitr.ac.in"

        login_after_verify = client.post(
            "/api/auth/login",
            json={"email": "akhil-verify@iitr.ac.in", "password": "password123"},
        )
        assert login_after_verify.status_code == 200
        assert "token" in login_after_verify.json()


def test_forgot_password_resets_password_and_revokes_old_sessions():
    with TestClient(app) as client:
        old_token, user = _signup(client, "Akhil", "akhil-reset@iitr.ac.in")
        unknown = client.post(
            "/api/auth/forgot-password",
            json={"email": "unknown-reset@iitr.ac.in"},
        )
        requested = client.post(
            "/api/auth/forgot-password",
            json={"email": user["email"]},
        )
        assert unknown.status_code == requested.status_code == 202
        assert unknown.json() == requested.json()

        code = SENT_VERIFICATION_CODES[user["email"]]
        invalid = client.post(
            "/api/auth/reset-password",
            json={
                "email": user["email"],
                "code": _wrong_code(code),
                "new_password": "newpassword456",
            },
        )
        assert invalid.status_code == 400

        reset = client.post(
            "/api/auth/reset-password",
            json={
                "email": user["email"],
                "code": code,
                "new_password": "newpassword456",
            },
        )
        assert reset.status_code == 200
        assert client.get(
            "/api/auth/me",
            headers=_auth_header(old_token),
        ).status_code == 401

        old_password_login = client.post(
            "/api/auth/login",
            json={"email": user["email"], "password": "password123"},
        )
        assert old_password_login.status_code == 401
        new_password_login = client.post(
            "/api/auth/login",
            json={"email": user["email"], "password": "newpassword456"},
        )
        assert new_password_login.status_code == 200


def test_signup_accepts_iitr_department_subdomain_emails():
    with TestClient(app) as client:
        for email in (
            "akhil_k@me.iitr.ac.in",
            "hardik@ee.iitr.ac.in",
            "student@another-branch.iitr.ac.in",
        ):
            response = client.post(
                "/api/auth/signup",
                json={"name": "IITR Student", "email": email, "password": "password123"},
            )
            assert response.status_code == 202
        external_email = client.post(
            "/api/auth/signup",
            json={
                "name": "External",
                "email": "student@example.com",
                "password": "password123",
            },
        )
        assert external_email.status_code == 422


def test_verification_code_expiry_attempt_limit_and_resend():
    with TestClient(app) as client:
        email = "akhil-otp-limits@iitr.ac.in"
        signup = client.post(
            "/api/auth/signup",
            json={"name": "Akhil", "email": email, "password": "password123"},
        )
        assert signup.status_code == 202
        original_code = SENT_VERIFICATION_CODES[email]

        db = database.SessionLocal()
        try:
            verification = db.query(database.EmailVerification).one()
            verification.expires_at = database.utcnow() - timedelta(minutes=1)
            verification.sent_at = database.utcnow() - timedelta(minutes=2)
            db.commit()
        finally:
            db.close()

        expired = client.post(
            "/api/auth/verify-email",
            json={"email": email, "code": original_code},
        )
        assert expired.status_code == 400

        resend = client.post("/api/auth/resend-verification", json={"email": email})
        assert resend.status_code == 202
        resent_code = SENT_VERIFICATION_CODES[email]
        assert resent_code != original_code

        for _ in range(5):
            invalid = client.post(
                "/api/auth/verify-email",
                json={"email": email, "code": _wrong_code(resent_code)},
            )
            assert invalid.status_code == 400

        locked = client.post(
            "/api/auth/verify-email",
            json={"email": email, "code": resent_code},
        )
        assert locked.status_code == 429

        db = database.SessionLocal()
        try:
            verification = db.query(database.EmailVerification).one()
            verification.sent_at = database.utcnow() - timedelta(minutes=2)
            db.commit()
        finally:
            db.close()
        resent = client.post("/api/auth/resend-verification", json={"email": email})
        assert resent.status_code == 202
        assert client.post(
            "/api/auth/verify-email",
            json={"email": email, "code": SENT_VERIFICATION_CODES[email]},
        ).status_code == 200


def test_existing_database_migration_marks_old_accounts_unverified():
    database.Base.metadata.drop_all(bind=database.engine)
    with database.engine.begin() as conn:
        conn.exec_driver_sql(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                email VARCHAR(255) UNIQUE,
                password_hash VARCHAR(255),
                upi_id VARCHAR(100) NOT NULL DEFAULT '',
                bhawan_room VARCHAR(100) NOT NULL DEFAULT '',
                is_guest BOOLEAN NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.exec_driver_sql(
            """
            INSERT INTO users
                (name, email, password_hash, upi_id, bhawan_room, is_guest, created_at)
            VALUES
                ('Akhil', 'legacy@iitr.ac.in', 'hash', '', '', 0, CURRENT_TIMESTAMP)
            """
        )

    database.init_db()
    db = database.SessionLocal()
    try:
        legacy_user = db.query(database.User).filter_by(email="legacy@iitr.ac.in").one()
        assert legacy_user.email_verified is False
    finally:
        db.close()


def test_full_hostel_expense_workflow():
    with TestClient(app) as client:
        # 1. Signup two students + update profile
        token1, user1 = _signup(
            client,
            "Akhil",
            "akhil@iitr.ac.in",
            upi_id="akhil@oksbi",
            bhawan_room="Rajendra Bhawan 204",
        )
        token2, user2 = _signup(
            client,
            "Rohan",
            "rohan@iitr.ac.in",
            upi_id="rohan@okicici",
            bhawan_room="Rajendra Bhawan 205",
        )

        # 2. Create group + add a placeholder guest roommate (name only, no email)
        grp_res = client.post(
            "/api/groups",
            json={"name": "RJB 204-205", "category": "Room", "description": "Wing expenses"},
            headers=_auth_header(token1),
        )
        assert grp_res.status_code == 201
        group = grp_res.json()

        guest_res = client.post(
            f"/api/groups/{group['id']}/guests",
            json={"name": "Kabir (Guest)", "bhawan_room": "RJB 206"},
            headers=_auth_header(token1),
        )
        assert guest_res.status_code == 201
        guest = guest_res.json()
        assert guest["is_guest"] is True
        assert guest["email"] is None

        # 3. User 1 logs an equal canteen expense split 2 ways (₹300 = 30000 paise)
        exp_res = client.post(
            f"/api/groups/{group['id']}/expenses",
            json={
                "title": "Nescafe Maggi & Chai",
                "category": "Canteen / Tapri",
                "amount_paise": 30000,
                "paid_by": user1["id"],
                "split_type": "equal",
                "splits": [{"user_id": user1["id"]}, {"user_id": guest["id"]}],
                "is_recurring": True,
            },
            headers=_auth_header(token1),
        )
        assert exp_res.status_code == 201
        exp_id = exp_res.json()["id"]

        # 4. User 2 previews invite code and joins while claiming Kabir's guest expenses
        prev = client.get(f"/api/groups/preview/{group['invite_code']}", headers=_auth_header(token2))
        assert prev.status_code == 200
        assert len(prev.json()["guests"]) == 1

        join_res = client.post(
            "/api/groups/join",
            json={"invite_code": group["invite_code"], "claim_guest_id": guest["id"]},
            headers=_auth_header(token2),
        )
        assert join_res.status_code == 200

        # 5. Repeat the recurring expense once
        rep_res = client.post(
            f"/api/groups/{group['id']}/expenses/{exp_id}/repeat",
            headers=_auth_header(token1),
        )
        assert rep_res.status_code == 201

        # 6. Check balances & simplified transfer (User 2 owes User 1 ₹300 total)
        detail = client.get(f"/api/groups/{group['id']}", headers=_auth_header(token1)).json()
        assert len(detail["members"]) == 2
        assert detail["my_balance_paise"] == 30000
        assert len(detail["simplified_transfers"]) == 1
        assert detail["simplified_transfers"][0]["from_user_id"] == user2["id"]
        assert detail["simplified_transfers"][0]["to_user_id"] == user1["id"]
        assert detail["simplified_transfers"][0]["amount_paise"] == 30000

        # 7. Record partial settlement of ₹100
        settle_res = client.post(
            f"/api/groups/{group['id']}/settlements",
            json={
                "from_user_id": user2["id"],
                "to_user_id": user1["id"],
                "amount_paise": 10000,
                "method": "UPI",
                "note": "Paid via GPay",
            },
            headers=_auth_header(token2),
        )
        assert settle_res.status_code == 201

        detail2 = client.get(f"/api/groups/{group['id']}", headers=_auth_header(token1)).json()
        assert detail2["my_balance_paise"] == 20000

        # 8. Export CSV
        csv_res = client.get(f"/api/groups/{group['id']}/export", headers=_auth_header(token1))
        assert csv_res.status_code == 200
        assert "Nescafe Maggi & Chai" in csv_res.text
        assert "Paid via GPay" in csv_res.text


def test_one_on_one_friend_ledger():
    with TestClient(app) as client:
        t1, u1 = _signup(client, "Akhil", "akhil2@iitr.ac.in")
        t2, u2 = _signup(client, "Vikram", "vikram@iitr.ac.in", upi_id="vikram@okaxis")

        # Add Vikram by email -> creates 1-on-1 ledger
        f_res = client.post(
            "/api/friends",
            json={"email": "vikram@iitr.ac.in"},
            headers=_auth_header(t1),
        )
        assert f_res.status_code == 201
        friend_group_id = f_res.json()["id"]

        # Calling again with same email reuses the existing 1-on-1 ledger
        f_res2 = client.post(
            "/api/friends",
            json={"email": "vikram@iitr.ac.in"},
            headers=_auth_header(t1),
        )
        assert f_res2.json()["id"] == friend_group_id

        # Log a ₹200 split 50-50
        exp = client.post(
            f"/api/groups/{friend_group_id}/expenses",
            json={
                "title": "Pizza",
                "category": "Canteen / Tapri",
                "amount_paise": 20000,
                "paid_by": u2["id"],
                "split_type": "equal",
                "splits": [{"user_id": u1["id"]}, {"user_id": u2["id"]}],
            },
            headers=_auth_header(t2),
        )
        assert exp.status_code == 201

        dash1 = client.get("/api/dashboard", headers=_auth_header(t1)).json()
        assert len(dash1["groups"]) == 0
        assert len(dash1["friends"]) == 1
        assert dash1["friends"][0]["name"] == "Vikram"
        assert dash1["friends"][0]["my_balance_paise"] == -10000
        assert dash1["friends"][0]["upi_id"] == "vikram@okaxis"


def test_friend_by_email_rejects_unregistered_and_invalid_emails():
    with TestClient(app) as client:
        token, user = _signup(client, "Akhil", "akhil3@iitr.ac.in")

        # Unregistered email -> 404, and nothing is created
        res = client.post(
            "/api/friends",
            json={"email": "ghost@iitr.ac.in"},
            headers=_auth_header(token),
        )
        assert res.status_code == 404
        assert "registered" in res.json()["detail"].lower()

        dash = client.get("/api/dashboard", headers=_auth_header(token)).json()
        assert dash["friends"] == []

        # Malformed email -> 422
        res = client.post(
            "/api/friends",
            json={"email": "not-an-email"},
            headers=_auth_header(token),
        )
        assert res.status_code == 422

        # Missing email -> 422 (a bare name no longer silently creates a guest here)
        res = client.post(
            "/api/friends",
            json={"name": "Kabir"},
            headers=_auth_header(token),
        )
        assert res.status_code == 422

        # Adding yourself -> 400
        res = client.post(
            "/api/friends",
            json={"email": "akhil3@iitr.ac.in"},
            headers=_auth_header(token),
        )
        assert res.status_code == 400


def test_guest_friend_by_name_only():
    with TestClient(app) as client:
        token, user = _signup(client, "Akhil", "akhil4@iitr.ac.in")

        res = client.post(
            "/api/friends/guest",
            json={"name": "Kabir", "upi_id": "kabir@okhdfc", "bhawan_room": "RJB 206"},
            headers=_auth_header(token),
        )
        assert res.status_code == 201
        body = res.json()
        assert body["name"] == "Kabir"
        assert body["invite_code"]

        # Name is required
        bad = client.post(
            "/api/friends/guest",
            json={"upi_id": "x@y"},
            headers=_auth_header(token),
        )
        assert bad.status_code == 422

        dash = client.get("/api/dashboard", headers=_auth_header(token)).json()
        assert len(dash["friends"]) == 1
        friend = dash["friends"][0]
        assert friend["name"] == "Kabir"
        assert friend["is_guest"] is True
        assert friend["upi_id"] == "kabir@okhdfc"

        # Guest ledger works like any other: log a bill and check the balance
        detail = client.get(f"/api/groups/{body['id']}", headers=_auth_header(token)).json()
        guest_id = detail["other_member"]["id"]
        exp = client.post(
            f"/api/groups/{body['id']}/expenses",
            json={
                "title": "Chai",
                "category": "Canteen / Tapri",
                "amount_paise": 10000,
                "paid_by": user["id"],
                "split_type": "equal",
                "splits": [{"user_id": user["id"]}, {"user_id": guest_id}],
            },
            headers=_auth_header(token),
        )
        assert exp.status_code == 201
        detail2 = client.get(f"/api/groups/{body['id']}", headers=_auth_header(token)).json()
        assert detail2["my_balance_paise"] == 5000
