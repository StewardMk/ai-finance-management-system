import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..deps import get_current_user
from ..ml import anomaly, categoriser
from ..models import Account, Transaction, User
from ..schemas import TransactionIn, TransactionOut, TransactionPatch

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


def to_out(t: Transaction) -> TransactionOut:
    return TransactionOut(
        id=t.id, date=t.date, merchant=t.merchant, description=t.description, type=t.type,
        amount=t.amount, category=t.category, categorySource=t.category_source,
        categoryConfidence=t.category_confidence, flagged=t.flagged_anomaly,
        accountId=t.account_id)


def past_amounts(db: Session, user_id: int, category: str, exclude_id: int | None = None) -> list[float]:
    q = select(Transaction.amount).where(
        Transaction.user_id == user_id, Transaction.type == "expense",
        Transaction.category == category)
    if exclude_id is not None:
        q = q.where(Transaction.id != exclude_id)
    return list(db.scalars(q))


def apply_category_and_flag(db: Session, t: Transaction, requested: str | None) -> None:
    """Shared by create and edit: user-chosen category wins; otherwise the
    categoriser decides; then the anomaly check runs against the user's history."""
    if t.type == "income":
        t.category, t.category_source, t.category_confidence, t.flagged_anomaly = None, "user", None, False
        return
    if requested:
        t.category, t.category_source, t.category_confidence = requested, "user", None
    else:
        t.category, t.category_confidence, t.category_source = categoriser.predict(
            f"{t.merchant} {t.description}".strip(), t.amount)
    t.flagged_anomaly = (t.category != config.NEEDS_REVIEW) and anomaly.is_anomalous(
        t.amount, past_amounts(db, t.user_id, t.category, exclude_id=t.id))


def check_account(db: Session, user: User, account_id: int | None) -> None:
    """An account id must belong to the signed-in user (same 404 as a missing one)."""
    if account_id is None:
        return
    a = db.get(Account, account_id)
    if a is None or a.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")


def get_owned(db: Session, user: User, txn_id: int) -> Transaction:
    t = db.get(Transaction, txn_id)
    if t is None or t.user_id != user.id:      # same answer either way: no existence leak
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Transaction not found")
    return t


@router.get("/recent", response_model=list[TransactionOut])
def recent(limit: int = Query(10, ge=1, le=100), db: Session = Depends(get_db),
           user: User = Depends(get_current_user)):
    rows = db.scalars(select(Transaction).where(Transaction.user_id == user.id)
                      .order_by(Transaction.date.desc(), Transaction.id.desc()).limit(limit))
    return [to_out(t) for t in rows]


@router.get("", response_model=list[TransactionOut])
def list_transactions(
    type: str | None = Query(None, pattern="^(expense|income)$"),
    category: str | None = None,
    date_from: dt.date | None = None,
    date_to: dt.date | None = None,
    flagged: bool | None = None,
    account_id: int | None = Query(None, ge=1),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    q = select(Transaction).where(Transaction.user_id == user.id)
    if type:
        q = q.where(Transaction.type == type)
    if category:
        q = q.where(Transaction.category == category)
    if date_from:
        q = q.where(Transaction.date >= date_from)
    if date_to:
        q = q.where(Transaction.date <= date_to)
    if flagged is not None:
        q = q.where(Transaction.flagged_anomaly == flagged)
    if account_id is not None:
        q = q.where(Transaction.account_id == account_id)
    q = q.order_by(Transaction.date.desc(), Transaction.id.desc()).limit(limit).offset(offset)
    return [to_out(t) for t in db.scalars(q)]


@router.post("", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create(body: TransactionIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    check_account(db, user, body.account_id)
    t = Transaction(user_id=user.id, date=body.date, amount=body.amount, type=body.type,
                    merchant=body.merchant, description=body.description,
                    account_id=body.account_id)
    apply_category_and_flag(db, t, body.category)
    db.add(t)
    db.commit()
    db.refresh(t)
    return to_out(t)


@router.get("/{txn_id}", response_model=TransactionOut)
def read(txn_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return to_out(get_owned(db, user, txn_id))


@router.patch("/{txn_id}", response_model=TransactionOut)
def update(txn_id: int, body: TransactionPatch, db: Session = Depends(get_db),
           user: User = Depends(get_current_user)):
    t = get_owned(db, user, txn_id)
    changes = body.model_dump(exclude_unset=True)
    if "account_id" in changes:
        check_account(db, user, changes["account_id"])
        t.account_id = changes["account_id"]          # null clears it
    for field in ("date", "amount", "merchant", "description"):
        if field in changes and changes[field] is not None:
            setattr(t, field, changes[field])
    # Re-run categorisation + anomaly check if anything that feeds them changed.
    if any(k in changes for k in ("amount", "merchant", "description", "category")):
        requested = changes.get("category")
        if requested is None and "category" not in changes and t.category_source == "user":
            requested = t.category              # keep an earlier manual choice
        apply_category_and_flag(db, t, requested)
    db.commit()
    db.refresh(t)
    return to_out(t)


@router.delete("/{txn_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete(txn_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.delete(get_owned(db, user, txn_id))
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
