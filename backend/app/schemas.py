import datetime as dt
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

from . import config

Category = Literal[
    "Rent & Housing", "Groceries", "Transport", "Savings & Family Support",
    "Education", "Utilities", "Entertainment & Eating Out", "Airtime & Data",
    "Personal & Other", "Health",
]


# ---- auth ----
class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    full_name: str = Field(default="", max_length=120)

    @field_validator("password")
    @classmethod
    def long_enough(cls, v: str) -> str:
        if len(v) < config.MIN_PASSWORD_LENGTH:
            raise ValueError(f"Password must be at least {config.MIN_PASSWORD_LENGTH} characters")
        return v


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    id: int
    email: str
    full_name: str
    profile: str
    model_config = {"from_attributes": True}


# ---- transactions ----
class TransactionIn(BaseModel):
    date: dt.date
    amount: float = Field(gt=0, description="Positive amount in ZMW")
    type: Literal["expense", "income"] = "expense"
    merchant: str = Field(default="", max_length=160)
    description: str = Field(default="", max_length=255)
    category: Category | None = Field(
        default=None, description="Leave empty to have the categoriser choose")


class TransactionPatch(BaseModel):
    date: dt.date | None = None
    amount: float | None = Field(default=None, gt=0)
    merchant: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, max_length=255)
    category: Category | None = None


class TransactionOut(BaseModel):
    id: int
    date: dt.date
    merchant: str
    description: str
    type: str
    amount: float
    category: str | None
    categorySource: str
    categoryConfidence: float | None
    flagged: bool


# ---- budgets ----
class BudgetIn(BaseModel):
    amount: float = Field(ge=0)


class BudgetOut(BaseModel):
    category: str
    amount: float
