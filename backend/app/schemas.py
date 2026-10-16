import datetime as dt
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from . import config

Category = Literal[
    "Rent & Housing", "Groceries", "Transport", "Savings & Family Support",
    "Education", "Utilities", "Entertainment & Eating Out", "Airtime & Data",
    "Personal & Other", "Health",
]


COMMON_PASSWORDS = {
    "password", "password1", "password12", "password123", "12345678", "123456789", "1234567890",
    "qwertyui", "qwerty123", "qwertyuiop", "11111111", "00000000", "iloveyou", "abc12345",
    "admin123", "letmein1", "welcome1", "demo1234x",
}


def _strip_nul(v):
    return v.replace("\x00", "") if isinstance(v, str) else v


def _check_date(v: dt.date) -> dt.date:
    latest = dt.date.today() + dt.timedelta(days=366)
    if v < dt.date(config.EARLIEST_DATE_YEAR, 1, 1) or v > latest:
        raise ValueError(f"Date must be between {config.EARLIEST_DATE_YEAR}-01-01 and {latest.isoformat()}")
    return v


# ---- auth ----
class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    full_name: str = Field(default="", max_length=120)

    model_config = {"extra": "ignore"}

    @field_validator("full_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        return _strip_nul(v).strip()

    @field_validator("password")
    @classmethod
    def strong_enough(cls, v: str) -> str:
        if len(v) < config.MIN_PASSWORD_LENGTH:
            raise ValueError(f"Password must be at least {config.MIN_PASSWORD_LENGTH} characters")
        if len(v.encode("utf-8")) > config.MAX_PASSWORD_BYTES:
            raise ValueError("Password is too long (72 bytes at most)")
        if "\x00" in v:
            raise ValueError("Password contains an invalid character")
        if v.lower() in COMMON_PASSWORDS or len(set(v)) < 3:
            raise ValueError("That password is too common. Choose a less guessable one")
        return v

    @model_validator(mode="after")
    def not_the_email(self):
        if self.password.lower() in (str(self.email).lower(), str(self.email).lower().split("@")[0]):
            raise ValueError("Password must not be the same as your email")
        return self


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
    amount: float = Field(ge=config.MIN_AMOUNT, le=config.MAX_AMOUNT, allow_inf_nan=False,
                          description="Positive amount in ZMW")
    type: Literal["expense", "income"] = "expense"
    merchant: str = Field(default="", max_length=160)
    description: str = Field(default="", max_length=255)
    category: Category | None = Field(
        default=None, description="Leave empty to have the categoriser choose")

    @field_validator("merchant", "description", mode="before")
    @classmethod
    def clean_text(cls, v):
        return _strip_nul(v)

    @field_validator("date")
    @classmethod
    def sane_date(cls, v):
        return _check_date(v)


class TransactionPatch(BaseModel):
    date: dt.date | None = None
    amount: float | None = Field(default=None, ge=config.MIN_AMOUNT, le=config.MAX_AMOUNT,
                                 allow_inf_nan=False)
    merchant: str | None = Field(default=None, max_length=160)
    description: str | None = Field(default=None, max_length=255)
    category: Category | None = None

    @field_validator("merchant", "description", mode="before")
    @classmethod
    def clean_text(cls, v):
        return _strip_nul(v)

    @field_validator("date")
    @classmethod
    def sane_date(cls, v):
        return None if v is None else _check_date(v)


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
    amount: float = Field(ge=0, le=config.MAX_AMOUNT, allow_inf_nan=False)


class BudgetOut(BaseModel):
    category: str
    amount: float
