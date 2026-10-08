from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..deps import get_current_user
from ..models import Budget, User
from ..schemas import BudgetIn, BudgetOut

router = APIRouter(prefix="/api/budgets", tags=["budgets"])


def check_category(category: str) -> None:
    if category not in config.CATEGORIES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Unknown category '{category}'")


@router.get("", response_model=list[BudgetOut])
def list_budgets(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(select(Budget).where(Budget.user_id == user.id).order_by(Budget.category))
    return [BudgetOut(category=b.category, amount=b.amount) for b in rows]


@router.put("/{category}", response_model=BudgetOut)
def set_budget(category: str, body: BudgetIn, db: Session = Depends(get_db),
               user: User = Depends(get_current_user)):
    """Create or replace the user's budget for one category."""
    check_category(category)
    b = db.scalar(select(Budget).where(Budget.user_id == user.id, Budget.category == category))
    if b is None:
        b = Budget(user_id=user.id, category=category, amount=body.amount)
        db.add(b)
    else:
        b.amount = body.amount
    db.commit()
    return BudgetOut(category=b.category, amount=b.amount)


@router.delete("/{category}", status_code=status.HTTP_204_NO_CONTENT)
def clear_budget(category: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Remove the user's own budget; that category goes back to the suggested one."""
    check_category(category)
    b = db.scalar(select(Budget).where(Budget.user_id == user.id, Budget.category == category))
    if b is not None:
        db.delete(b)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
