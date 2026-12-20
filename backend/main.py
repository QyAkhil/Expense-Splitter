"""FastAPI REST API for IIT-R Hostel Expense Splitter."""

import csv
import io
import os
import secrets
import string
import sys
from contextlib import asynccontextmanager

# Allow running from either project root (`uvicorn backend.main:app`) or `backend/` (`uvicorn main:app`)
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if BASE_DIR not in sys.path:
    sys.path.insert(0, BASE_DIR)

from fastapi import Depends, FastAPI, HTTPException, Query, Response, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from auth import create_access_token, get_current_user, hash_password, verify_password
from database import (
    Expense,
    ExpenseSplit,
    Group,
    GroupMember,
    Settlement,
    User,
    get_db,
    init_db,
    utcnow,
)
from debt_simplifier import (
    calculate_splits,
    compute_direct_debts,
    compute_net_balances,
    simplify_debts,
)
from schemas import (
    ClaimGuestRequest,
    ExpenseCreateRequest,
    FriendCreateRequest,
    GroupCreateRequest,
    GroupMemberCreateRequest,
    GroupJoinRequest,
    GuestFriendRequest,
    GuestMemberRequest,
    LoginRequest,
    ProfileUpdateRequest,
    SettlementCreateRequest,
    SignupRequest,
    AuthResponse,
    UserOut,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database tables on startup."""
    init_db()
    yield


app = FastAPI(title="IIT-R Hostel Expense Splitter API", version="1.0.0", lifespan=lifespan)

allowed_origins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
extra_origin = os.getenv("FRONTEND_ORIGIN")
if extra_origin:
    allowed_origins.append(extra_origin)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def _serialize_user(user: User) -> dict:
    return UserOut(
        id=user.id,
        name=user.name,
        username=user.username,
        upi_id=user.upi_id,
        is_guest=user.is_guest,
    ).model_dump()

def _generate_invite_code(db: Session) -> str:
    alphabet = string.ascii_uppercase + string.digits
    for _ in range(20):
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        if not db.query(Group).filter(Group.invite_code == code).first():
            return code
    raise HTTPException(status_code=500, detail="Could not generate unique invite code")


def _require_group_member(db: Session, group_id: int, user_id: int) -> Group:
    group = db.query(Group).filter(Group.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    membership = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == user_id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=403, detail="You are not a member of this group")
    return group


def _load_group_ledger(db: Session, group_id: int):
    members = (
        db.query(GroupMember)
        .options(joinedload(GroupMember.user))
        .filter(GroupMember.group_id == group_id)
        .order_by(GroupMember.joined_at.asc())
        .all()
    )
    expenses = (
        db.query(Expense)
        .options(joinedload(Expense.splits), joinedload(Expense.payer))
        .filter(Expense.group_id == group_id)
        .order_by(Expense.expense_date.desc(), Expense.id.desc())
        .all()
    )
    settlements = (
        db.query(Settlement)
        .filter(Settlement.group_id == group_id)
        .order_by(Settlement.settled_at.desc(), Settlement.id.desc())
        .all()
    )
    return members, expenses, settlements


def _expenses_to_dicts(expenses: list[Expense]) -> list[dict]:
    return [
        {
            "paid_by": exp.paid_by,
            "amount_paise": exp.amount_paise,
            "splits": [{"user_id": s.user_id, "amount_paise": s.amount_paise} for s in exp.splits],
        }
        for exp in expenses
    ]


def _settlements_to_dicts(settlements: list[Settlement]) -> list[dict]:
    return [
        {
            "from_user_id": st.from_user_id,
            "to_user_id": st.to_user_id,
            "amount_paise": st.amount_paise,
        }
        for st in settlements
    ]


def _merge_guest_into_user(db: Session, group_id: int, guest_id: int, target_user_id: int) -> None:
    if guest_id == target_user_id:
        return
    guest = db.query(User).filter(User.id == guest_id, User.is_guest.is_(True)).first()
    if not guest:
        raise HTTPException(status_code=404, detail="Guest member not found")

    guest_membership = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == guest_id)
        .first()
    )
    if not guest_membership:
        raise HTTPException(status_code=404, detail="Guest is not in this group")

    db.query(Expense).filter(Expense.group_id == group_id, Expense.paid_by == guest_id).update(
        {"paid_by": target_user_id}
    )
    db.query(Expense).filter(Expense.group_id == group_id, Expense.created_by == guest_id).update(
        {"created_by": target_user_id}
    )
    group_expense_ids = [
        row[0] for row in db.query(Expense.id).filter(Expense.group_id == group_id).all()
    ]
    if group_expense_ids:
        # Handle expenses where both guest and target user had splits by merging amounts
        for exp_id in group_expense_ids:
            guest_split = (
                db.query(ExpenseSplit)
                .filter(ExpenseSplit.expense_id == exp_id, ExpenseSplit.user_id == guest_id)
                .first()
            )
            if not guest_split:
                continue
            target_split = (
                db.query(ExpenseSplit)
                .filter(ExpenseSplit.expense_id == exp_id, ExpenseSplit.user_id == target_user_id)
                .first()
            )
            if target_split:
                target_split.amount_paise += guest_split.amount_paise
                db.delete(guest_split)
            else:
                guest_split.user_id = target_user_id

    db.query(Settlement).filter(
        Settlement.group_id == group_id, Settlement.from_user_id == guest_id
    ).update({"from_user_id": target_user_id})
    db.query(Settlement).filter(
        Settlement.group_id == group_id, Settlement.to_user_id == guest_id
    ).update({"to_user_id": target_user_id})

    db.delete(guest_membership)
    db.flush()
    remaining_memberships = db.query(GroupMember).filter(GroupMember.user_id == guest_id).count()
    if remaining_memberships == 0:
        db.delete(guest)


def _create_direct_ledger(db: Session, current_user: User, other_user: User) -> dict:
    """Create a 1-on-1 ledger (a direct group) between the current user and another user."""
    direct_group = Group(
        name=f"{current_user.name} & {other_user.name}",
        category="Direct",
        description="1-on-1 friend ledger",
        invite_code=_generate_invite_code(db),
        is_direct=True,
        created_by=current_user.id,
    )
    db.add(direct_group)
    db.flush()

    db.add(GroupMember(group_id=direct_group.id, user_id=current_user.id, role="admin"))
    db.add(GroupMember(group_id=direct_group.id, user_id=other_user.id, role="member"))
    db.commit()
    return {"id": direct_group.id, "name": other_user.name, "invite_code": direct_group.invite_code}


@app.get("/api/health")
def health_check():
    """Health check endpoint."""
    return {"status": "ok"}


@app.post("/api/auth/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(
    payload: SignupRequest,
    db: Session = Depends(get_db),
):
    username = payload.username.strip().lower()
    if db.query(User).filter(User.username == username).first():
        raise HTTPException(status_code=409, detail="That username is already taken")
    user = User(
        name=payload.name.strip(),
        username=username,
        password_hash=hash_password(payload.password),
        is_guest=False,
        email_verified=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="That username is already taken")
    db.refresh(user)
    return {"token": create_access_token(user.id, user.token_version), "user": _serialize_user(user)}


@app.post("/api/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    """Sign in with a username and password. Legacy accounts may use their old email."""
    identifier = payload.username.strip().lower()
    user = db.query(User).filter(User.username == identifier, User.is_guest.is_(False)).first()
    if user is None and "@" in identifier:
        user = (
            db.query(User)
            .filter(
                User.email == identifier,
                User.is_guest.is_(False),
                User.email_verified.is_(True),
            )
            .first()
        )
    if user is None or not verify_password(payload.password, user.password_hash or ""):
        raise HTTPException(status_code=401, detail="Incorrect username or password")
    return {"token": create_access_token(user.id, user.token_version), "user": _serialize_user(user)}


@app.get("/api/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    """Return the authenticated user's profile."""
    return _serialize_user(current_user)


@app.get("/api/users/search")
def search_users(
    q: str = Query(..., min_length=2, max_length=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Search registered accounts by username or display name."""
    term = q.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    if len(term) < 2:
        return []
    matches = (
        db.query(User)
        .filter(
            User.is_guest.is_(False),
            User.username.isnot(None),
            User.id != current_user.id,
            or_(
                User.username.ilike(f"%{term}%", escape="\\"),
                User.name.ilike(f"%{term}%", escape="\\"),
            ),
        )
        .order_by(User.username.asc())
        .limit(10)
        .all()
    )
    return [{"id": user.id, "name": user.name, "username": user.username} for user in matches]


@app.put("/api/auth/profile", response_model=UserOut)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update profile details; a username can only be chosen once."""
    if current_user.username is None:
        if payload.username is None:
            raise HTTPException(status_code=400, detail="Choose a username to finish setting up your profile")
        username = payload.username.strip().lower()
        existing = db.query(User).filter(User.username == username).first()
        if existing:
            raise HTTPException(status_code=409, detail="That username is already taken")
        current_user.username = username
    elif payload.username and payload.username.strip().lower() != current_user.username:
        raise HTTPException(status_code=400, detail="Your username cannot be changed after it is set")
    current_user.name = payload.name.strip()
    current_user.upi_id = payload.upi_id.strip()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="That username is already taken")
    db.refresh(current_user)
    return _serialize_user(current_user)


@app.get("/api/dashboard")
def get_dashboard(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Return cross-group net balances, group summaries, and recent expenses."""
    memberships = (
        db.query(GroupMember)
        .options(joinedload(GroupMember.group))
        .filter(GroupMember.user_id == current_user.id)
        .all()
    )

    groups_out = []
    friends_out = []
    total_owed_to_me = 0
    total_i_owe = 0
    recent_expenses = []

    for m in memberships:
        grp = m.group
        members, expenses, settlements = _load_group_ledger(db, grp.id)
        member_ids = [gm.user_id for gm in members]
        balances = compute_net_balances(
            _expenses_to_dicts(expenses),
            _settlements_to_dicts(settlements),
            member_ids,
        )
        my_bal = balances.get(current_user.id, 0)
        if my_bal > 0:
            total_owed_to_me += my_bal
        elif my_bal < 0:
            total_i_owe += -my_bal

        total_spent = sum(exp.amount_paise for exp in expenses)
        other_member = next((gm.user for gm in members if gm.user_id != current_user.id), None)

        if grp.is_direct:
            display_name = other_member.name if other_member else grp.name
            friends_out.append({
                "id": grp.id,
                "name": display_name,
                "upi_id": other_member.upi_id if other_member else "",
                "is_guest": other_member.is_guest if other_member else False,
                "invite_code": grp.invite_code,
                "total_spent_paise": total_spent,
                "my_balance_paise": my_bal,
                "expense_count": len(expenses),
                "created_at": grp.created_at,
            })
        else:
            display_name = grp.name
            groups_out.append({
                "id": grp.id,
                "name": grp.name,
                "category": grp.category,
                "description": grp.description,
                "invite_code": grp.invite_code,
                "member_count": len(members),
                "total_spent_paise": total_spent,
                "my_balance_paise": my_bal,
                "expense_count": len(expenses),
                "created_at": grp.created_at,
            })

        for exp in expenses[:5]:
            recent_expenses.append({
                "id": exp.id,
                "group_id": grp.id,
                "group_name": display_name,
                "is_direct": grp.is_direct,
                "title": exp.title,
                "category": exp.category,
                "amount_paise": exp.amount_paise,
                "paid_by_name": exp.payer.name,
                "expense_date": exp.expense_date,
            })

    recent_expenses.sort(key=lambda e: e["expense_date"], reverse=True)
    groups_out.sort(key=lambda g: g["created_at"], reverse=True)
    friends_out.sort(key=lambda f: f["created_at"], reverse=True)

    return {
        "total_owed_to_me_paise": total_owed_to_me,
        "total_i_owe_paise": total_i_owe,
        "net_balance_paise": total_owed_to_me - total_i_owe,
        "groups": groups_out,
        "friends": friends_out,
        "recent_expenses": recent_expenses[:8],
    }


@app.post("/api/friends", status_code=status.HTTP_201_CREATED)
def create_or_get_friend(
    payload: FriendCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create (or return existing) 1-on-1 ledger with a registered user by username.

    Unregistered usernames are rejected. To track someone who has not signed up, use POST /api/friends/guest.
    """
    username = payload.username.strip().lower()
    target_user = db.query(User).filter(
        User.username == username,
        User.is_guest.is_(False),
    ).first()
    if target_user and target_user.id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot add yourself as a friend")
    if not target_user:
        raise HTTPException(
            status_code=404,
            detail="No registered account found with that username",
        )

    # Reuse existing 1-on-1 ledger between these two users if one already exists
    my_direct_ids = [
        row[0]
        for row in db.query(GroupMember.group_id)
        .join(Group, Group.id == GroupMember.group_id)
        .filter(GroupMember.user_id == current_user.id, Group.is_direct.is_(True))
        .all()
    ]
    if my_direct_ids:
        existing_link = (
            db.query(GroupMember)
            .filter(GroupMember.group_id.in_(my_direct_ids), GroupMember.user_id == target_user.id)
            .first()
        )
        if existing_link:
            grp = db.query(Group).filter(Group.id == existing_link.group_id).first()
            return {"id": grp.id, "name": target_user.name, "invite_code": grp.invite_code}

    return _create_direct_ledger(db, current_user, target_user)


@app.post("/api/groups/{group_id}/members", status_code=status.HTTP_201_CREATED)
def add_registered_group_member(
    group_id: int,
    payload: GroupMemberCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add an existing registered user to a group by username."""
    _require_group_member(db, group_id, current_user.id)
    username = payload.username.strip().lower()
    target = db.query(User).filter(
        User.username == username,
        User.is_guest.is_(False),
    ).first()
    if not target:
        raise HTTPException(status_code=404, detail="No registered account found with that username")
    if target.id == current_user.id:
        raise HTTPException(status_code=400, detail="You are already in this group")
    existing = db.query(GroupMember).filter(
        GroupMember.group_id == group_id,
        GroupMember.user_id == target.id,
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="That user is already in this group")
    db.add(GroupMember(group_id=group_id, user_id=target.id, role="member"))
    db.commit()
    return {"id": target.id, "name": target.name, "username": target.username}


@app.post("/api/friends/guest", status_code=status.HTTP_201_CREATED)
def create_guest_friend(
    payload: GuestFriendRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a 1-on-1 ledger with an UNREGISTERED person, identified by name only (no email)."""
    guest = User(
        name=payload.name.strip(),
        email=None,
        upi_id=payload.upi_id.strip(),
        is_guest=True,
    )
    db.add(guest)
    db.flush()
    return _create_direct_ledger(db, current_user, guest)


@app.post("/api/groups", status_code=status.HTTP_201_CREATED)
def create_group(
    payload: GroupCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new hostel expense group."""
    group = Group(
        name=payload.name.strip(),
        category=payload.category.strip(),
        description=payload.description.strip(),
        invite_code=_generate_invite_code(db),
        created_by=current_user.id,
    )
    db.add(group)
    db.flush()

    db.add(GroupMember(group_id=group.id, user_id=current_user.id, role="admin"))
    db.commit()
    db.refresh(group)
    return {
        "id": group.id,
        "name": group.name,
        "category": group.category,
        "description": group.description,
        "invite_code": group.invite_code,
    }


@app.get("/api/groups/preview/{invite_code}")
def preview_group_by_code(
    invite_code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Preview a group and any unclaimed guest roommates before joining."""
    code = invite_code.strip().upper()
    group = db.query(Group).filter(Group.invite_code == code).first()
    if not group:
        raise HTTPException(status_code=404, detail="No group found with that invite code")

    members = (
        db.query(GroupMember)
        .options(joinedload(GroupMember.user))
        .filter(GroupMember.group_id == group.id)
        .all()
    )
    already_member = any(m.user_id == current_user.id for m in members)
    guests = [
        {"id": m.user.id, "name": m.user.name}
        for m in members
        if m.user.is_guest
    ]
    return {
        "id": group.id,
        "name": group.name,
        "category": group.category,
        "member_count": len(members),
        "already_member": already_member,
        "guests": guests,
    }


@app.post("/api/groups/join")
def join_group(
    payload: GroupJoinRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Join an existing group by invite code, optionally claiming a guest placeholder."""
    code = payload.invite_code.strip().upper()
    group = db.query(Group).filter(Group.invite_code == code).first()
    if not group:
        raise HTTPException(status_code=404, detail="Invalid invite code")

    existing = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group.id, GroupMember.user_id == current_user.id)
        .first()
    )
    if not existing:
        db.add(GroupMember(group_id=group.id, user_id=current_user.id, role="member"))
        db.flush()

    if payload.claim_guest_id is not None:
        _merge_guest_into_user(db, group.id, payload.claim_guest_id, current_user.id)

    db.commit()
    return {"group_id": group.id, "name": group.name}


@app.get("/api/groups/{group_id}")
def get_group_detail(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get complete group ledger, member balances, simplified & direct debts, and analytics."""
    group = _require_group_member(db, group_id, current_user.id)
    members, expenses, settlements = _load_group_ledger(db, group_id)

    member_ids = [m.user_id for m in members]
    exp_dicts = _expenses_to_dicts(expenses)
    set_dicts = _settlements_to_dicts(settlements)

    balances = compute_net_balances(exp_dicts, set_dicts, member_ids)
    simplified = simplify_debts(balances)
    direct = compute_direct_debts(exp_dicts, set_dicts)

    user_map = {m.user.id: _serialize_user(m.user) for m in members}
    members_out = [
        {
            **user_map[m.user_id],
            "role": m.role,
            "balance_paise": balances.get(m.user_id, 0),
        }
        for m in members
    ]

    expenses_out = [
        {
            "id": exp.id,
            "title": exp.title,
            "category": exp.category,
            "amount_paise": exp.amount_paise,
            "paid_by": exp.paid_by,
            "paid_by_name": user_map.get(exp.paid_by, {}).get("name", "Unknown"),
            "split_type": exp.split_type,
            "is_recurring": exp.is_recurring,
            "notes": exp.notes,
            "items_json": exp.items_json,
            "expense_date": exp.expense_date,
            "splits": [
                {
                    "user_id": s.user_id,
                    "user_name": user_map.get(s.user_id, {}).get("name", "Unknown"),
                    "amount_paise": s.amount_paise,
                    "share_value": s.share_value,
                }
                for s in exp.splits
            ],
        }
        for exp in expenses
    ]

    settlements_out = [
        {
            "id": st.id,
            "from_user_id": st.from_user_id,
            "from_user_name": user_map.get(st.from_user_id, {}).get("name", "Unknown"),
            "to_user_id": st.to_user_id,
            "to_user_name": user_map.get(st.to_user_id, {}).get("name", "Unknown"),
            "amount_paise": st.amount_paise,
            "method": st.method,
            "note": st.note,
            "settled_at": st.settled_at,
        }
        for st in settlements
    ]

    def _enrich_transfers(transfers: list[dict]) -> list[dict]:
        enriched = []
        for t in transfers:
            frm = user_map.get(t["from_user_id"], {})
            to = user_map.get(t["to_user_id"], {})
            enriched.append({
                **t,
                "from_user_name": frm.get("name", "Unknown"),
                "to_user_name": to.get("name", "Unknown"),
                "to_upi_id": to.get("upi_id", ""),
            })
        return enriched

    # Analytics: spending by category and total paid/share per member
    category_totals: dict[str, int] = {}
    paid_totals: dict[int, int] = {uid: 0 for uid in member_ids}
    share_totals: dict[int, int] = {uid: 0 for uid in member_ids}
    for exp in expenses:
        category_totals[exp.category] = category_totals.get(exp.category, 0) + exp.amount_paise
        paid_totals[exp.paid_by] = paid_totals.get(exp.paid_by, 0) + exp.amount_paise
        for s in exp.splits:
            share_totals[s.user_id] = share_totals.get(s.user_id, 0) + s.amount_paise

    analytics = {
        "total_spent_paise": sum(exp.amount_paise for exp in expenses),
        "by_category": [
            {"category": cat, "amount_paise": amt}
            for cat, amt in sorted(category_totals.items(), key=lambda x: -x[1])
        ],
        "by_member": [
            {
                "user_id": uid,
                "name": user_map[uid]["name"],
                "paid_paise": paid_totals.get(uid, 0),
                "share_paise": share_totals.get(uid, 0),
            }
            for uid in member_ids
        ],
    }

    other_member = next((m for m in members_out if m["id"] != current_user.id), None)

    return {
        "id": group.id,
        "name": other_member["name"] if group.is_direct and other_member else group.name,
        "category": group.category,
        "description": group.description,
        "invite_code": group.invite_code,
        "is_direct": group.is_direct,
        "other_member": other_member,
        "created_by": group.created_by,
        "my_balance_paise": balances.get(current_user.id, 0),
        "members": members_out,
        "expenses": expenses_out,
        "settlements": settlements_out,
        "simplified_transfers": _enrich_transfers(simplified),
        "direct_transfers": _enrich_transfers(direct),
        "analytics": analytics,
    }


@app.post("/api/groups/{group_id}/guests", status_code=status.HTTP_201_CREATED)
def add_guest_member(
    group_id: int,
    payload: GuestMemberRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add a placeholder guest roommate so expenses can be split before they sign up."""
    _require_group_member(db, group_id, current_user.id)
    guest = User(
        name=payload.name.strip(),
        email=None,
        upi_id=payload.upi_id.strip(),
        is_guest=True,
    )
    db.add(guest)
    db.flush()
    db.add(GroupMember(group_id=group_id, user_id=guest.id, role="member"))
    db.commit()
    db.refresh(guest)
    return _serialize_user(guest)


@app.post("/api/groups/{group_id}/guests/{guest_id}/claim")
def claim_guest_member(
    group_id: int,
    guest_id: int,
    payload: ClaimGuestRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Merge a placeholder guest's expenses/settlements into a registered member."""
    _require_group_member(db, group_id, current_user.id)
    target_id = payload.target_user_id or current_user.id
    target_member = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == target_id)
        .first()
    )
    if not target_member:
        raise HTTPException(status_code=400, detail="Target user must be a member of the group")
    _merge_guest_into_user(db, group_id, guest_id, target_id)
    db.commit()
    return {"status": "merged"}


@app.delete("/api/groups/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a group (group creator only)."""
    group = _require_group_member(db, group_id, current_user.id)
    if group.created_by != current_user.id:
        raise HTTPException(status_code=403, detail="Only the group creator can delete this group")
    db.delete(group)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _validate_and_compute_splits(
    db: Session,
    group_id: int,
    payload: ExpenseCreateRequest,
):
    member_ids = {
        row[0] for row in db.query(GroupMember.user_id).filter(GroupMember.group_id == group_id).all()
    }
    if payload.paid_by not in member_ids:
        raise HTTPException(status_code=400, detail="Payer must be a member of this group")
    for s in payload.splits:
        if s.user_id not in member_ids:
            raise HTTPException(status_code=400, detail="All split participants must be group members")
    try:
        return calculate_splits(
            payload.amount_paise,
            payload.split_type,
            [s.model_dump() for s in payload.splits],
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/groups/{group_id}/expenses", status_code=status.HTTP_201_CREATED)
def create_expense(
    group_id: int,
    payload: ExpenseCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add a new expense with validated integer-paise splits."""
    _require_group_member(db, group_id, current_user.id)
    computed = _validate_and_compute_splits(db, group_id, payload)

    expense = Expense(
        group_id=group_id,
        paid_by=payload.paid_by,
        created_by=current_user.id,
        title=payload.title.strip(),
        category=payload.category.strip(),
        amount_paise=payload.amount_paise,
        split_type=payload.split_type,
        is_recurring=payload.is_recurring,
        notes=payload.notes.strip(),
        items_json=payload.items_json,
        expense_date=payload.expense_date or utcnow(),
    )
    db.add(expense)
    db.flush()
    for split in computed:
        db.add(
            ExpenseSplit(
                expense_id=expense.id,
                user_id=split.user_id,
                amount_paise=split.amount_paise,
                share_value=split.share_value,
            )
        )
    db.commit()
    return {"id": expense.id}


@app.put("/api/groups/{group_id}/expenses/{expense_id}")
def update_expense(
    group_id: int,
    expense_id: int,
    payload: ExpenseCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update an existing expense and recompute its splits."""
    _require_group_member(db, group_id, current_user.id)
    expense = (
        db.query(Expense)
        .filter(Expense.id == expense_id, Expense.group_id == group_id)
        .first()
    )
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")

    computed = _validate_and_compute_splits(db, group_id, payload)

    expense.paid_by = payload.paid_by
    expense.title = payload.title.strip()
    expense.category = payload.category.strip()
    expense.amount_paise = payload.amount_paise
    expense.split_type = payload.split_type
    expense.is_recurring = payload.is_recurring
    expense.notes = payload.notes.strip()
    expense.items_json = payload.items_json
    if payload.expense_date:
        expense.expense_date = payload.expense_date

    db.query(ExpenseSplit).filter(ExpenseSplit.expense_id == expense.id).delete()
    for split in computed:
        db.add(
            ExpenseSplit(
                expense_id=expense.id,
                user_id=split.user_id,
                amount_paise=split.amount_paise,
                share_value=split.share_value,
            )
        )
    db.commit()
    return {"id": expense.id}


@app.post("/api/groups/{group_id}/expenses/{expense_id}/repeat", status_code=status.HTTP_201_CREATED)
def repeat_expense(
    group_id: int,
    expense_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Clone an expense (e.g., monthly recurring Wi-Fi/rent) for today."""
    _require_group_member(db, group_id, current_user.id)
    original = (
        db.query(Expense)
        .options(joinedload(Expense.splits))
        .filter(Expense.id == expense_id, Expense.group_id == group_id)
        .first()
    )
    if not original:
        raise HTTPException(status_code=404, detail="Expense not found")

    clone = Expense(
        group_id=group_id,
        paid_by=original.paid_by,
        created_by=current_user.id,
        title=original.title,
        category=original.category,
        amount_paise=original.amount_paise,
        split_type=original.split_type,
        is_recurring=original.is_recurring,
        notes=original.notes,
        items_json=original.items_json,
        expense_date=utcnow(),
    )
    db.add(clone)
    db.flush()
    for s in original.splits:
        db.add(
            ExpenseSplit(
                expense_id=clone.id,
                user_id=s.user_id,
                amount_paise=s.amount_paise,
                share_value=s.share_value,
            )
        )
    db.commit()
    return {"id": clone.id}


@app.delete("/api/groups/{group_id}/expenses/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    group_id: int,
    expense_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete an expense from the group."""
    _require_group_member(db, group_id, current_user.id)
    expense = (
        db.query(Expense)
        .filter(Expense.id == expense_id, Expense.group_id == group_id)
        .first()
    )
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
    db.delete(expense)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.post("/api/groups/{group_id}/settlements", status_code=status.HTTP_201_CREATED)
def record_settlement(
    group_id: int,
    payload: SettlementCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record a cash/UPI settlement between two group members."""
    _require_group_member(db, group_id, current_user.id)
    if payload.from_user_id == payload.to_user_id:
        raise HTTPException(status_code=400, detail="Payer and receiver must be different members")

    member_ids = {
        row[0] for row in db.query(GroupMember.user_id).filter(GroupMember.group_id == group_id).all()
    }
    if payload.from_user_id not in member_ids or payload.to_user_id not in member_ids:
        raise HTTPException(status_code=400, detail="Both users must belong to the group")

    settlement = Settlement(
        group_id=group_id,
        from_user_id=payload.from_user_id,
        to_user_id=payload.to_user_id,
        amount_paise=payload.amount_paise,
        method=payload.method,
        note=payload.note.strip(),
    )
    db.add(settlement)
    db.commit()
    return {"id": settlement.id}


@app.delete("/api/groups/{group_id}/settlements/{settlement_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_settlement(
    group_id: int,
    settlement_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a recorded settlement."""
    _require_group_member(db, group_id, current_user.id)
    settlement = (
        db.query(Settlement)
        .filter(Settlement.id == settlement_id, Settlement.group_id == group_id)
        .first()
    )
    if not settlement:
        raise HTTPException(status_code=404, detail="Settlement not found")
    db.delete(settlement)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@app.get("/api/groups/{group_id}/export")
def export_group_csv(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Export group expenses and settlements as a downloadable CSV file."""
    group = _require_group_member(db, group_id, current_user.id)
    members, expenses, settlements = _load_group_ledger(db, group_id)
    user_names = {m.user_id: m.user.name for m in members}

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Type", "Date", "Title / Note", "Category / Method", "Paid By / From", "To / Split Summary", "Amount (INR)"])

    for exp in expenses:
        split_summary = "; ".join(
            f"{user_names.get(s.user_id, '?')}: Rs {s.amount_paise / 100:.2f}"
            for s in exp.splits
        )
        writer.writerow([
            "Expense",
            exp.expense_date.strftime("%Y-%m-%d"),
            exp.title,
            exp.category,
            user_names.get(exp.paid_by, "Unknown"),
            split_summary,
            f"{exp.amount_paise / 100:.2f}",
        ])

    for st in settlements:
        writer.writerow([
            "Settlement",
            st.settled_at.strftime("%Y-%m-%d"),
            st.note or "Settle-up",
            st.method,
            user_names.get(st.from_user_id, "Unknown"),
            user_names.get(st.to_user_id, "Unknown"),
            f"{st.amount_paise / 100:.2f}",
        ])

    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in group.name).strip("_") or "group"
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}_ledger.csv"'},
    )
