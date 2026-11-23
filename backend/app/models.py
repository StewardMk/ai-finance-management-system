import datetime as dt

from sqlalchemy import (Boolean, Date, DateTime, Float, ForeignKey, Index, Integer,
                        String, UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(120), default="")
    profile: Mapped[str] = mapped_column(String(120), default="")
    monthly_income_base: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    transactions: Mapped[list["Transaction"]] = relationship(
        back_populates="user", cascade="all, delete-orphan")
    budgets: Mapped[list["Budget"]] = relationship(
        back_populates="user", cascade="all, delete-orphan")
    accounts: Mapped[list["Account"]] = relationship(
        back_populates="user", cascade="all, delete-orphan")
    transfers: Mapped[list["Transfer"]] = relationship(
        back_populates="user", cascade="all, delete-orphan")


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (Index("ix_txn_user_date", "user_id", "date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    date: Mapped[dt.date] = mapped_column(Date)
    merchant: Mapped[str] = mapped_column(String(160), default="")
    description: Mapped[str] = mapped_column(String(255), default="")
    type: Mapped[str] = mapped_column(String(10))            # "expense" | "income"
    amount: Mapped[float] = mapped_column(Float)              # always positive, ZMW
    category: Mapped[str | None] = mapped_column(String(60), nullable=True)  # null for income
    category_source: Mapped[str] = mapped_column(String(20), default="user")  # user|predicted|needs_review
    category_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    flagged_anomaly: Mapped[bool] = mapped_column(Boolean, default=False)
    # Which wallet/bank the money moved in. Null = not assigned (older data).
    account_id: Mapped[int | None] = mapped_column(ForeignKey("accounts.id"), nullable=True, index=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    user: Mapped[User] = relationship(back_populates="transactions")


class Budget(Base):
    """A budget the user set themselves. Categories without a row fall back to the
    system-suggested budget (Notebook 3)."""
    __tablename__ = "budgets"
    __table_args__ = (UniqueConstraint("user_id", "category", name="uq_budget_user_cat"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    category: Mapped[str] = mapped_column(String(60))
    amount: Mapped[float] = mapped_column(Float)

    user: Mapped[User] = relationship(back_populates="budgets")


class Account(Base):
    """A place the user keeps money: Airtel Money, MTN MoMo, a bank, cash."""
    __tablename__ = "accounts"
    __table_args__ = (UniqueConstraint("user_id", "name", name="uq_account_user_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(60))
    kind: Mapped[str] = mapped_column(String(20), default="other")   # mobile_money|bank|cash|other
    opening_balance: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    user: Mapped[User] = relationship(back_populates="accounts")


class Transfer(Base):
    """Money moved between two of the user's own accounts. It is deliberately NOT a
    transaction, so it never counts as spending or income in forecasts and budgets.
    Any fee is stored as a normal expense (fee_transaction_id)."""
    __tablename__ = "transfers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    from_account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"))
    to_account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"))
    date: Mapped[dt.date] = mapped_column(Date)
    amount: Mapped[float] = mapped_column(Float)
    note: Mapped[str] = mapped_column(String(160), default="")
    fee_transaction_id: Mapped[int | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)

    user: Mapped[User] = relationship(back_populates="transfers")
