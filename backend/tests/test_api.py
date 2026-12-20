"""End-to-end API integration tests for IIT-R Hostel Expense Splitter."""

import os
import sys
import hashlib

import pytest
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


@pytest.fixture(autouse=True)
def clean_db():
    database.Base.metadata.drop_all(bind=database.engine)
    database.Base.metadata.create_all(bind=database.engine)
    yield
    database.Base.metadata.drop_all(bind=database.engine)


def _auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _signup(client, name: str, username: str, **extra):
    res = client.post(
        "/api/auth/signup",
        json={"name": name, "username": username, "password": "password123"},
    )
    assert res.status_code == 201
    result = res.json()
    profile_fields = {key: extra[key] for key in ("upi_id",) if key in extra}
    if profile_fields:
        profile_fields.update({"name": name, "username": username})
        updated = client.put(
            "/api/auth/profile",
            headers=_auth_header(result["token"]),
            json=profile_fields,
        )
        assert updated.status_code == 200
        result["user"] = updated.json()
    return result["token"], result["user"]


def test_username_signup_login_and_protected_profile():
    with TestClient(app) as client:
        token, user = _signup(client, "Akhil Sharma", "akhil_7")
        assert user["username"] == "akhil_7"
        assert "bhawan_room" not in user
        assert client.get("/api/auth/me", headers=_auth_header(token)).json() == user
        assert client.get("/api/auth/me").status_code == 401
        signed_in = client.post(
            "/api/auth/login",
            json={"username": "AKHIL_7", "password": "password123"},
        )
        assert signed_in.status_code == 200
        assert signed_in.json()["user"]["id"] == user["id"]
        assert client.post(
            "/api/auth/login",
            json={"username": "akhil_7", "password": "incorrect"},
        ).status_code == 401
        assert client.post(
            "/api/auth/signup",
            json={"name": "Duplicate", "username": "AKHIL_7", "password": "password123"},
        ).status_code == 409
        changed_username = client.put(
            "/api/auth/profile",
            headers=_auth_header(token),
            json={
                "name": user["name"],
                "username": "different_name",
                "upi_id": "",
            },
        )
        assert changed_username.status_code == 400


def test_existing_database_migration_adds_username_without_losing_legacy_passwords():
    database.Base.metadata.drop_all(bind=database.engine)
    legacy_salt = "legacy-salt"
    legacy_password_hash = hashlib.pbkdf2_hmac(
        "sha256", b"legacy-password", legacy_salt.encode(), 120_000
    ).hex()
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
                email_verified BOOLEAN NOT NULL DEFAULT 1,
                token_version INTEGER NOT NULL DEFAULT 0,
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.exec_driver_sql(
            f"""
            INSERT INTO users
                (name, email, password_hash, upi_id, bhawan_room, is_guest, created_at)
            VALUES
                ('Legacy Student', 'legacy@iitr.ac.in', '{legacy_salt}${legacy_password_hash}', '', 'RJB 204', 0, CURRENT_TIMESTAMP)
            """
        )

    database.init_db()
    with database.engine.connect() as conn:
        remaining_user_columns = {
            row[1] for row in conn.exec_driver_sql("PRAGMA table_info(users)").fetchall()
        }
    assert "bhawan_room" not in remaining_user_columns
    db = database.SessionLocal()
    try:
        legacy_user = db.query(database.User).filter_by(email="legacy@iitr.ac.in").one()
        assert legacy_user.username is None
        assert legacy_user.password_hash == f"{legacy_salt}${legacy_password_hash}"
    finally:
        db.close()
    with TestClient(app) as client:
        legacy_login = client.post(
            "/api/auth/login",
            json={"username": "legacy@iitr.ac.in", "password": "legacy-password"},
        )
        assert legacy_login.status_code == 200
        assert legacy_login.json()["user"]["username"] is None
        updated = client.put(
            "/api/auth/profile",
            headers=_auth_header(legacy_login.json()["token"]),
            json={
                "name": "Legacy Student",
                "username": "legacy_student",
                "upi_id": "",
            },
        )
        assert updated.status_code == 200
        assert updated.json()["username"] == "legacy_student"
        locked_username = client.put(
            "/api/auth/profile",
            headers=_auth_header(legacy_login.json()["token"]),
            json={
                "name": "Legacy Student",
                "username": "another_username",
                "upi_id": "",
            },
        )
        assert locked_username.status_code == 400


def test_search_by_name_or_username_and_add_existing_user_to_group():
    with TestClient(app) as client:
        owner_token, owner = _signup(client, "Akhil Sharma", "akhil")
        _, target = _signup(client, "Rohan Mehta", "rohan_mehta")

        by_name = client.get(
            "/api/users/search?q=Rohan",
            headers=_auth_header(owner_token),
        )
        assert by_name.status_code == 200
        assert by_name.json() == [
            {"id": target["id"], "name": "Rohan Mehta", "username": "rohan_mehta"}
        ]
        by_username = client.get(
            "/api/users/search?q=ROHAN_",
            headers=_auth_header(owner_token),
        )
        assert by_username.json()[0]["username"] == "rohan_mehta"

        group = client.post(
            "/api/groups",
            json={"name": "Roommates"},
            headers=_auth_header(owner_token),
        ).json()
        added = client.post(
            f"/api/groups/{group['id']}/members",
            json={"username": "rohan_mehta"},
            headers=_auth_header(owner_token),
        )
        assert added.status_code == 201
        duplicate = client.post(
            f"/api/groups/{group['id']}/members",
            json={"username": "rohan_mehta"},
            headers=_auth_header(owner_token),
        )
        assert duplicate.status_code == 409
        detail = client.get(
            f"/api/groups/{group['id']}",
            headers=_auth_header(owner_token),
        )
        assert {member["id"] for member in detail.json()["members"]} == {
            owner["id"],
            target["id"],
        }


def test_full_hostel_expense_workflow():
    with TestClient(app) as client:
        # 1. Signup two students + update profile
        token1, user1 = _signup(
            client,
            "Akhil",
            "akhil",
            upi_id="akhil@oksbi",
        )
        token2, user2 = _signup(
            client,
            "Rohan",
            "rohan",
            upi_id="rohan@okicici",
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
            json={"name": "Kabir (Guest)"},
            headers=_auth_header(token1),
        )
        assert guest_res.status_code == 201
        guest = guest_res.json()
        assert guest["is_guest"] is True
        assert guest["username"] is None
        assert "bhawan_room" not in guest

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
        t1, u1 = _signup(client, "Akhil", "akhil2")
        t2, u2 = _signup(client, "Vikram", "vikram", upi_id="vikram@okaxis")

        # Add Vikram by username -> creates 1-on-1 ledger
        f_res = client.post(
            "/api/friends",
            json={"username": "VIKRAM"},
            headers=_auth_header(t1),
        )
        assert f_res.status_code == 201
        friend_group_id = f_res.json()["id"]

        # Calling again reuses the existing 1-on-1 ledger
        f_res2 = client.post(
            "/api/friends",
            json={"username": "vikram"},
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


def test_friend_by_username_rejects_unknown_invalid_and_self():
    with TestClient(app) as client:
        token, user = _signup(client, "Akhil", "akhil3")

        # Unknown username -> 404, and nothing is created
        res = client.post(
            "/api/friends",
            json={"username": "ghost_user"},
            headers=_auth_header(token),
        )
        assert res.status_code == 404
        assert "registered" in res.json()["detail"].lower()

        dash = client.get("/api/dashboard", headers=_auth_header(token)).json()
        assert dash["friends"] == []

        # Invalid username -> 422
        res = client.post(
            "/api/friends",
            json={"username": "x"},
            headers=_auth_header(token),
        )
        assert res.status_code == 422

        # Missing username -> 422
        res = client.post(
            "/api/friends",
            json={"name": "Kabir"},
            headers=_auth_header(token),
        )
        assert res.status_code == 422

        # Adding yourself -> 400
        res = client.post(
            "/api/friends",
            json={"username": "akhil3"},
            headers=_auth_header(token),
        )
        assert res.status_code == 400


def test_guest_friend_by_name_only():
    with TestClient(app) as client:
        token, user = _signup(client, "Akhil", "akhil4")

        res = client.post(
            "/api/friends/guest",
            json={"name": "Kabir", "upi_id": "kabir@okhdfc"},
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
