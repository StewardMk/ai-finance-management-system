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
    account_id: int | None = Field(default=None, ge=1, description="Which account the money moved in")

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
    account_id: int | None = Field(default=None, ge=1)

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
    accountId: int | None = None


# ---- budgets ----
class BudgetIn(BaseModel):
    amount: float = Field(ge=0, le=config.MAX_AMOUNT, allow_inf_nan=False)


class BudgetOut(BaseModel):
    category: str
    amount: float


# ---- accounts and transfers ----
AccountKind = Literal["mobile_money", "bank", "cash", "other"]


class AccountIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    kind: AccountKind = "other"
    opening_balance: float = Field(default=0.0, ge=0, le=config.MAX_AMOUNT, allow_inf_nan=False)

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, v):
        return _strip_nul(v).strip() if isinstance(v, str) else v


class AccountPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    kind: AccountKind | None = None
    opening_balance: float | None = Field(default=None, ge=0, le=config.MAX_AMOUNT, allow_inf_nan=False)

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, v):
        return _strip_nul(v).strip() if isinstance(v, str) else v


class AccountOut(BaseModel):
    id: int
    name: str
    kind: str
    openingBalance: float
    balance: float


class AccountsOut(BaseModel):
    accounts: list[AccountOut]
    totalBalance: float
    unassignedCount: int          # transactions not yet linked to an account


class TransferIn(BaseModel):
    from_account_id: int = Field(ge=1)
    to_account_id: int = Field(ge=1)
    amount: float = Field(ge=config.MIN_AMOUNT, le=config.MAX_AMOUNT, allow_inf_nan=False)
    fee: float = Field(default=0.0, ge=0, le=config.MAX_AMOUNT, allow_inf_nan=False)
    date: dt.date
    note: str = Field(default="", max_length=160)

    @field_validator("note", mode="before")
    @classmethod
    def clean_note(cls, v):
        return _strip_nul(v)

    @field_validator("date")
    @classmethod
    def sane_date(cls, v):
        return _check_date(v)

    @model_validator(mode="after")
    def different_accounts(self):
        if self.from_account_id == self.to_account_id:
            raise ValueError("A transfer needs two different accounts")
        return self


class TransferOut(BaseModel):
    id: int
    date: dt.date
    fromAccountId: int
    toAccountId: int
    amount: float
    fee: float
    note: str


# ---- payment messages (SMS / notifications) ----
MAX_MESSAGES = 20
MAX_MESSAGE_CHARS = 2000


class ParseMessagesIn(BaseModel):
    messages: list[str] = Field(min_length=1, max_length=MAX_MESSAGES)

    @field_validator("messages", mode="before")
    @classmethod
    def clean_messages(cls, v):
        if not isinstance(v, list):
            return v
        out = []
        for m in v:
            m = _strip_nul(m)
            if isinstance(m, str) and len(m) > MAX_MESSAGE_CHARS:
                raise ValueError(f"Each message must be {MAX_MESSAGE_CHARS} characters or fewer")
            out.append(m)
        return out


class ParsedItemOut(BaseModel):
    index: int                                   # which pasted message it came from
    status: Literal["parsed", "ignored", "unrecognised"]
    reason: str = ""
    provider: str = ""
    event: str = ""
    label: str = ""
    suggestedType: str = ""                      # expense | income | transfer_out | transfer_in
    amount: float | None = None
    currency: str = "ZMW"
    needsFx: bool = False                        # amount is in a foreign currency
    merchant: str = ""
    description: str = ""
    counterparty: str = ""
    date: dt.date | None = None
    dateAssumed: bool = False                    # message had no date: today was used
    reference: str = ""
    accountHint: str = ""
    suggestedAccountId: int | None = None
    suggestedFromAccountId: int | None = None
    suggestedToAccountId: int | None = None
    categoryHint: str | None = None
    possibleOwnTransfer: bool = False
    confidence: float = 0.0
    notes: list[str] = []
    duplicate: Literal["exact", "possible"] | None = None


class ParseMessagesOut(BaseModel):
    items: list[ParsedItemOut]
