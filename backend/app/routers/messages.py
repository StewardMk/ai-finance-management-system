"""Turn pasted payment messages into drafts for the user to review. Nothing is saved here."""
import datetime as dt

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Account, Transaction, User
from ..parsers import ParsedMessage, merge_duplicates, parse_message
from ..schemas import ParsedItemOut, ParseMessagesIn, ParseMessagesOut

router = APIRouter(prefix="/api/messages", tags=["messages"])

LABELS = {
    "payment": "Payment", "received": "Money received", "send_money": "Money sent",
    "cash_withdrawal": "Cash withdrawal", "card_purchase": "Card purchase",
    "card_topup": "Card top-up", "bank_debit": "Bank debit", "bank_credit": "Bank credit",
    "bank_transfer": "Bank transfer",
}


def _find(accounts: list[Account], words: tuple[str, ...], exclude: tuple[str, ...] = ()) -> int | None:
    """Id of the one account whose name contains a keyword; None if none or ambiguous."""
    hits = [a.id for a in accounts
            if any(w in a.name.lower() for w in words) and not any(x in a.name.lower() for x in exclude)]
    return hits[0] if len(hits) == 1 else None


def _provider_account(accounts: list[Account], m: ParsedMessage) -> int | None:
    if "virtual card" in m.account_hint.lower():
        return _find(accounts, ("virtual", "card"))
    if m.provider == "mtn_momo":
        return _find(accounts, ("mtn", "momo"), exclude=("virtual", "card"))
    if m.provider == "airtel_money":
        return _find(accounts, ("airtel",))
    if m.provider == "zicb":
        return _find(accounts, ("zicb",)) or _only(accounts, "bank")
    return None


def _only(accounts: list[Account], kind: str) -> int | None:
    hits = [a.id for a in accounts if a.kind == kind]
    return hits[0] if len(hits) == 1 else None


def _suggest(accounts: list[Account], m: ParsedMessage) -> dict:
    mine = _provider_account(accounts, m)
    if m.event == "cash_withdrawal":
        return {"from": mine, "to": _only(accounts, "cash")}
    if m.event == "card_topup":
        return {"from": _find(accounts, ("mtn", "momo"), exclude=("virtual", "card")), "to": mine}
    return {"account": mine}


def _duplicate(db: Session, user: User, m: ParsedMessage, day: dt.date) -> str | None:
    """'exact' = the same provider reference is already in a saved transaction;
    'possible' = same day, type and amount (could be a manual entry of the same payment)."""
    if m.suggested_type not in ("expense", "income") or m.needs_fx:
        return None
    if m.reference:
        hit = db.scalar(select(Transaction.id).where(
            Transaction.user_id == user.id, Transaction.description.contains(m.reference)).limit(1))
        if hit:
            return "exact"
    hit = db.scalar(select(Transaction.id).where(
        Transaction.user_id == user.id, Transaction.type == m.suggested_type,
        Transaction.date == day, Transaction.amount == m.amount).limit(1))
    return "possible" if hit else None


def _split(text: str) -> list[str]:
    """Several messages pasted one per line are read one by one. A single message that
    wraps over lines stays whole: we only split when at least two lines are recognised."""
    lines = [ln for ln in (x.strip() for x in text.splitlines()) if ln]
    if len(lines) < 2:
        return [text]
    known = sum(parse_message(ln).status != "unrecognised" for ln in lines)
    return lines if known >= 2 else [text]


@router.post("/parse", response_model=ParseMessagesOut)
def parse(body: ParseMessagesIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    accounts = list(db.scalars(select(Account).where(Account.user_id == user.id)))
    items: list[ParsedItemOut] = []
    parsed: list[tuple[int, ParsedMessage]] = []
    for idx, raw in enumerate(body.messages):
        for text in _split(raw):
            r = parse_message(text)
            if r.status != "parsed":
                items.append(ParsedItemOut(index=idx, status=r.status, reason=r.reason))
            else:
                parsed.append((idx, r.message))

    kept = merge_duplicates([m for _, m in parsed])
    origin = {id(m): i for i, m in parsed}
    today = dt.date.today()
    for m in kept:
        day = m.occurred_at.date() if m.occurred_at else today
        desc_parts = [m.description]
        if m.needs_fx:
            desc_parts = [f"{m.currency} {m.amount:.2f} card purchase"]
        if m.reference:
            desc_parts.append(f"ref {m.reference}")
        s = _suggest(accounts, m)
        items.append(ParsedItemOut(
            index=origin[id(m)], status="parsed", provider=m.provider, event=m.event,
            label=LABELS.get(m.event, m.event), suggestedType=m.suggested_type, amount=m.amount,
            currency=m.currency, needsFx=m.needs_fx,
            merchant=m.merchant or m.counterparty or m.description,
            description=" · ".join(p for p in desc_parts if p)[:255], counterparty=m.counterparty,
            date=day, dateAssumed=m.occurred_at is None, reference=m.reference,
            accountHint=m.account_hint, suggestedAccountId=s.get("account"),
            suggestedFromAccountId=s.get("from"), suggestedToAccountId=s.get("to"),
            categoryHint=m.category_hint or None, possibleOwnTransfer=m.possible_own_transfer,
            confidence=m.confidence, notes=m.notes, duplicate=_duplicate(db, user, m, day)))
    items.sort(key=lambda i: i.index)
    return ParseMessagesOut(items=items)
