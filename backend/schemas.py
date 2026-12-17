"""Pydantic schemas for request validation and response serialization."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

EMAIL_PATTERN = (
    r"^[^@\s]+@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)*iitr\.ac\.in$"
)


class SignupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: str = Field(..., min_length=3, max_length=255, pattern=EMAIL_PATTERN)
    password: str = Field(..., min_length=6, max_length=128)
    upi_id: str = Field(default="", max_length=100)
    bhawan_room: str = Field(default="", max_length=100)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255, pattern=EMAIL_PATTERN)
    password: str = Field(..., min_length=1, max_length=128)


class EmailVerificationRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255, pattern=EMAIL_PATTERN)
    code: str = Field(..., pattern=r"^\d{6}$")


class ResendVerificationRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255, pattern=EMAIL_PATTERN)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255, pattern=EMAIL_PATTERN)


class ResetPasswordRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255, pattern=EMAIL_PATTERN)
    code: str = Field(..., pattern=r"^\d{6}$")
    new_password: str = Field(..., min_length=6, max_length=128)


class ProfileUpdateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    upi_id: str = Field(default="", max_length=100)
    bhawan_room: str = Field(default="", max_length=100)


class UserOut(BaseModel):
    id: int
    name: str
    email: str | None
    upi_id: str
    bhawan_room: str
    is_guest: bool


class AuthResponse(BaseModel):
    token: str
    user: UserOut


class GroupCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    category: str = Field(default="Room", max_length=50)
    description: str = Field(default="", max_length=300)


class FriendCreateRequest(BaseModel):
    """Add a REGISTERED user as a 1-on-1 friend. Email is required and must belong to an account."""

    email: str = Field(..., min_length=3, max_length=255, pattern=EMAIL_PATTERN)


class GuestFriendRequest(BaseModel):
    """Add an UNREGISTERED person as a 1-on-1 friend placeholder. Name only, no email."""

    name: str = Field(..., min_length=1, max_length=100)
    upi_id: str = Field(default="", max_length=100)
    bhawan_room: str = Field(default="", max_length=100)


class GroupJoinRequest(BaseModel):
    invite_code: str = Field(..., min_length=4, max_length=12)
    claim_guest_id: int | None = None


class GuestMemberRequest(BaseModel):
    """Placeholder roommate inside a group. Guests have no email."""

    name: str = Field(..., min_length=1, max_length=100)
    upi_id: str = Field(default="", max_length=100)
    bhawan_room: str = Field(default="", max_length=100)


class ClaimGuestRequest(BaseModel):
    target_user_id: int | None = None


class SplitInput(BaseModel):
    user_id: int
    amount_paise: int | None = None
    share_value: float | None = None


class ExpenseCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=150)
    category: str = Field(default="Other", max_length=50)
    amount_paise: int = Field(..., gt=0)
    paid_by: int
    split_type: Literal["equal", "exact", "percentage", "shares"]
    splits: list[SplitInput] = Field(..., min_length=1)
    is_recurring: bool = False
    notes: str = Field(default="", max_length=500)
    items_json: str | None = None
    expense_date: datetime | None = None


class SettlementCreateRequest(BaseModel):
    from_user_id: int
    to_user_id: int
    amount_paise: int = Field(..., gt=0)
    method: Literal["UPI", "Cash", "Other"] = "UPI"
    note: str = Field(default="", max_length=300)
