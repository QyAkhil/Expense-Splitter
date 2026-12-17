"""Database connection and SQLAlchemy ORM models (SQLite locally, PostgreSQL-ready via DATABASE_URL)."""

import os
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    create_engine,
    event,
    inspect,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./hostel_split.db")

# Render / Heroku sometimes supply postgres:// instead of postgresql://
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1)

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def utcnow() -> datetime:
    """Return current UTC timestamp."""
    return datetime.now(timezone.utc)


class User(Base):
    """Registered user or placeholder guest roommate."""

    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(255), unique=True, nullable=True, index=True)
    password_hash = Column(String(255), nullable=True)
    upi_id = Column(String(100), default="", nullable=False)
    bhawan_room = Column(String(100), default="", nullable=False)
    is_guest = Column(Boolean, default=False, nullable=False)
    email_verified = Column(Boolean, default=False, nullable=False)
    token_version = Column(Integer, default=0, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)


class EmailVerification(Base):
    """Short-lived one-time code used to verify an account's email address."""

    __tablename__ = "email_verifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    code_hash = Column(String(64), nullable=False)
    purpose = Column(String(30), default="signup", nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    sent_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    attempts = Column(Integer, default=0, nullable=False)


class Group(Base):
    """Shared expense group (room, mess table, trip, or club event)."""

    __tablename__ = "groups"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    category = Column(String(50), default="Room", nullable=False)
    description = Column(String(300), default="", nullable=False)
    invite_code = Column(String(12), unique=True, nullable=False, index=True)
    is_direct = Column(Boolean, default=False, nullable=False)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    members = relationship("GroupMember", back_populates="group", cascade="all, delete-orphan")
    expenses = relationship("Expense", back_populates="group", cascade="all, delete-orphan")
    settlements = relationship("Settlement", back_populates="group", cascade="all, delete-orphan")


class GroupMember(Base):
    """Membership linking users to groups."""

    __tablename__ = "group_members"
    __table_args__ = (UniqueConstraint("group_id", "user_id", name="uq_group_user"),)

    id = Column(Integer, primary_key=True, index=True)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(20), default="member", nullable=False)
    joined_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    group = relationship("Group", back_populates="members")
    user = relationship("User")


class Expense(Base):
    """Expense paid by one member and split across group members (in integer paise)."""

    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    paid_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    title = Column(String(150), nullable=False)
    category = Column(String(50), default="Other", nullable=False)
    amount_paise = Column(Integer, nullable=False)
    split_type = Column(String(20), default="equal", nullable=False)
    is_recurring = Column(Boolean, default=False, nullable=False)
    notes = Column(String(500), default="", nullable=False)
    items_json = Column(Text, nullable=True)
    expense_date = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    group = relationship("Group", back_populates="expenses")
    payer = relationship("User", foreign_keys=[paid_by])
    splits = relationship("ExpenseSplit", back_populates="expense", cascade="all, delete-orphan")


class ExpenseSplit(Base):
    """Individual user's share of an expense in integer paise."""

    __tablename__ = "expense_splits"

    id = Column(Integer, primary_key=True, index=True)
    expense_id = Column(Integer, ForeignKey("expenses.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    amount_paise = Column(Integer, nullable=False)
    share_value = Column(Float, nullable=True)

    expense = relationship("Expense", back_populates="splits")
    user = relationship("User")


class Settlement(Base):
    """Recorded payment from one group member to another."""

    __tablename__ = "settlements"

    id = Column(Integer, primary_key=True, index=True)
    group_id = Column(Integer, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False, index=True)
    from_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    to_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    amount_paise = Column(Integer, nullable=False)
    method = Column(String(30), default="UPI", nullable=False)
    note = Column(String(300), default="", nullable=False)
    settled_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    group = relationship("Group", back_populates="settlements")
    from_user = relationship("User", foreign_keys=[from_user_id])
    to_user = relationship("User", foreign_keys=[to_user_id])


def init_db() -> None:
    """Create all database tables if they do not exist and apply light column migrations."""
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        user_cols = {column["name"] for column in inspect(conn).get_columns("users")}
        if "email_verified" not in user_cols:
            conn.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE"
            )
        if "token_version" not in user_cols:
            conn.exec_driver_sql(
                "ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0"
            )
        verification_cols = {
            column["name"] for column in inspect(conn).get_columns("email_verifications")
        }
        if "purpose" not in verification_cols:
            conn.exec_driver_sql(
                "ALTER TABLE email_verifications ADD COLUMN purpose VARCHAR(30) NOT NULL DEFAULT 'signup'"
            )
        if DATABASE_URL.startswith("sqlite"):
            group_cols = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(groups)").fetchall()}
            if "is_direct" not in group_cols:
                conn.exec_driver_sql("ALTER TABLE groups ADD COLUMN is_direct BOOLEAN NOT NULL DEFAULT 0")


def get_db():
    """FastAPI dependency yielding a SQLAlchemy database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
