"""Accounts (wallets/banks) with live balances, and transfers between them.

balance = opening balance + income - expenses (on that account)
          - transfers out + transfers in
A transfer is not a transaction: it moves money but is never spending or income."""
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Account, Transaction, Transfer, User
from ..schemas import (AccountIn, AccountOut, AccountPatch, AccountsOut, TransferIn,
                       TransferOut)

router = APIRouter(prefix="/api", tags=["accounts"])

FEE_CATEGORY = "Personal & Other"


def balances(db: Session, user_id: int) -> dict[int, float]:
    """Current balance per account id, computed from the records."""
    accts = {a.id: a.opening_balance for a in db.scalars(select(Account).where(Account.user_id == user_id))}
    bal = dict(accts)
    for acc, typ, total in db.execute(
            select(Transaction.account_id, Transaction.type, func.sum(Transaction.amount))
            .where(Transaction.user_id == user_id, Transaction.account_id.is_not(None))
            .group_by(Transaction.account_id, Transaction.type)):
        if acc in bal:
            bal[acc] += total if typ == "income" else -total
    for t in db.scalars(select(Transfer).where(Transfer.user_id == user_id)):
        bal[t.from_account_id] -= t.amount
        bal[t.to_account_id] += t.amount
    return {k: round(v, 2) for k, v in bal.items()}


def account_out(a: Account, bal: float) -> AccountOut:
    return AccountOut(id=a.id, name=a.name, kind=a.kind, openingBalance=a.opening_balance, balance=bal)


def get_account(db: Session, user: User, account_id: int) -> Account:
    a = db.get(Account, account_id)
    if a is None or a.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Account not found")
    return a


@router.get("/accounts", response_model=AccountsOut)
def list_accounts(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    bal = balances(db, user.id)
    rows = db.scalars(select(Account).where(Account.user_id == user.id).order_by(Account.name))
    out = [account_out(a, bal[a.id]) for a in rows]
    unassigned = db.scalar(select(func.count()).select_from(Transaction).where(
        Transaction.user_id == user.id, Transaction.account_id.is_(None))) or 0
    return AccountsOut(accounts=out, totalBalance=round(sum(a.balance for a in out), 2),
                       unassignedCount=unassigned)


@router.post("/accounts", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(body: AccountIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    a = Account(user_id=user.id, name=body.name, kind=body.kind, opening_balance=body.opening_balance)
    db.add(a)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have an account with that name")
    return account_out(a, balances(db, user.id)[a.id])


@router.patch("/accounts/{account_id}", response_model=AccountOut)
def update_account(account_id: int, body: AccountPatch, db: Session = Depends(get_db),
                   user: User = Depends(get_current_user)):
    a = get_account(db, user, account_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(a, field, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "You already have an account with that name")
    return account_out(a, balances(db, user.id)[a.id])


@router.delete("/accounts/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(account_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    a = get_account(db, user, account_id)
    used = db.scalar(select(func.count()).select_from(Transaction).where(Transaction.account_id == a.id)) \
        or db.scalar(select(func.count()).select_from(Transfer).where(
            (Transfer.from_account_id == a.id) | (Transfer.to_account_id == a.id)))
    if used:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "This account has transactions or transfers, so it can't be deleted")
    db.delete(a)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---- transfers ----
def transfer_out(t: Transfer, fee: float) -> TransferOut:
    return TransferOut(id=t.id, date=t.date, fromAccountId=t.from_account_id,
                       toAccountId=t.to_account_id, amount=t.amount, fee=fee, note=t.note)


def fee_of(db: Session, t: Transfer) -> float:
    if t.fee_transaction_id is None:
        return 0.0
    f = db.get(Transaction, t.fee_transaction_id)
    return f.amount if f else 0.0


@router.get("/transfers", response_model=list[TransferOut])
def list_transfers(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(select(Transfer).where(Transfer.user_id == user.id)
                      .order_by(Transfer.date.desc(), Transfer.id.desc()).limit(200))
    return [transfer_out(t, fee_of(db, t)) for t in rows]


@router.post("/transfers", response_model=TransferOut, status_code=status.HTTP_201_CREATED)
def create_transfer(body: TransferIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    src = get_account(db, user, body.from_account_id)
    dst = get_account(db, user, body.to_account_id)
    fee_txn = None
    if body.fee > 0:                       # the fee is real spending, taken from the sending account
        fee_txn = Transaction(user_id=user.id, date=body.date, amount=body.fee, type="expense",
                              merchant="Transfer fee", description=f"{src.name} to {dst.name}",
                              category=FEE_CATEGORY, category_source="user", account_id=src.id)
        db.add(fee_txn)
        db.flush()
    t = Transfer(user_id=user.id, from_account_id=src.id, to_account_id=dst.id, date=body.date,
                 amount=body.amount, note=body.note,
                 fee_transaction_id=fee_txn.id if fee_txn else None)
    db.add(t)
    db.commit()
    db.refresh(t)
    return transfer_out(t, body.fee)


@router.delete("/transfers/{transfer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transfer(transfer_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    t = db.get(Transfer, transfer_id)
    if t is None or t.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Transfer not found")
    fee_id = t.fee_transaction_id
    db.delete(t)
    db.flush()
    if fee_id is not None:
        f = db.get(Transaction, fee_id)
        if f is not None:
            db.delete(f)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
