"""Forecast, monthly totals and recommendations — computed live from the user's
own transactions, so a new transaction changes the next forecast immediately."""
import datetime as dt
import re

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..ml import forecasting, recommendations
from ..models import Budget, Transaction, User

router = APIRouter(prefix="/api", tags=["insights"])

MONTH_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def parse_month(value: str | None, default: dt.date) -> dt.date:
    if value is None:
        return default
    if not MONTH_RE.match(value):
        raise HTTPException(422, "month must look like 2026-07")
    y, m = value.split("-")
    return dt.date(int(y), int(m), 1)


def user_expenses(db: Session, user: User):
    rows = db.execute(select(Transaction.date, Transaction.category, Transaction.amount)
                      .where(Transaction.user_id == user.id, Transaction.type == "expense"))
    return [(d, c, a) for d, c, a in rows if c is not None]


def latest_data_month(db: Session, user: User) -> dt.date | None:
    d = db.scalar(select(func.max(Transaction.date)).where(
        Transaction.user_id == user.id, Transaction.type == "expense"))
    return forecasting.month_start(d) if d else None


def build_report(db: Session, user: User, month: str | None):
    latest = latest_data_month(db, user)
    if latest is None:
        return None, []
    target = parse_month(month, forecasting.add_months(latest, 1))
    grid = forecasting.monthly_grid(user_expenses(db, user))
    fc = forecasting.forecast_month(grid, target)
    budgets = {b.category: b.amount for b in db.scalars(select(Budget).where(Budget.user_id == user.id))}
    return target, recommendations.build_items(fc, budgets)


@router.get("/forecast")
def forecast(month: str | None = Query(None, description="YYYY-MM; defaults to the month after your latest data"),
             db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    target, items = build_report(db, user, month)
    if target is None:
        return {"month": None, "items": [], "totalForecast": 0.0, "totalBudget": 0.0}
    keep = ("category", "lastMonthSpend", "forecastNextMonth", "budget", "variance",
            "variancePct", "isOverBudget")
    return {
        "month": target.strftime("%Y-%m"),
        "items": [{k: i[k] for k in keep} for i in items],
        "totalForecast": round(sum(i["forecastNextMonth"] for i in items), 2),
        "totalBudget": round(sum(i["budget"] for i in items), 2),
    }


@router.get("/recommendations")
def get_recommendations(month: str | None = Query(None), db: Session = Depends(get_db),
                        user: User = Depends(get_current_user)):
    target, items = build_report(db, user, month)
    return {
        "month": target.strftime("%Y-%m") if target else None,
        "summary": recommendations.summary(items),
        "items": items,
    }


@router.get("/spend/monthly-total")
def monthly_total(months: int = Query(6, ge=1, le=36), db: Session = Depends(get_db),
                  user: User = Depends(get_current_user)):
    latest = latest_data_month(db, user)
    if latest is None:
        return []
    start = forecasting.add_months(latest, -(months - 1))
    rows = db.execute(select(Transaction.date, Transaction.amount).where(
        Transaction.user_id == user.id, Transaction.type == "expense",
        Transaction.date >= start))
    totals: dict[dt.date, float] = {}
    for d, a in rows:
        totals[forecasting.month_start(d)] = totals.get(forecasting.month_start(d), 0.0) + a
    out = []
    for i in range(months):
        m = forecasting.add_months(start, i)
        out.append({"month": m.strftime("%Y-%m"), "label": m.strftime("%b"),
                    "value": round(totals.get(m, 0.0), 2)})
    return out
