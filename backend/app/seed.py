"""Load the six synthetic profiles as demo accounts with their full history.

    python -m app.seed

Accounts: u01@demo.local ... u06@demo.local, password 'demo1234'.
"""
import datetime as dt

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import config
from .database import Base, SessionLocal, engine
from .models import Transaction, User
from .security import hash_password

DEMO_PASSWORD = "demo1234"
SOURCE_MAP = {"original": "user", "predicted": "predicted", "needs_review": "needs_review"}


def seed(db: Session, password: str = DEMO_PASSWORD, only_users: list[str] | None = None) -> dict:
    profiles = pd.read_csv(config.DATA_DIR / "user_profiles.csv")
    txns = pd.read_csv(config.DATA_DIR / "clean_transactions.csv", parse_dates=["date"])
    ext_path = config.DATA_DIR / "demo_extension_2026-07_onwards.csv"
    ext = pd.read_csv(ext_path, parse_dates=["date"]) if ext_path.exists() else None
    pw_hash = hash_password(password)
    created = 0
    for _, p in profiles.iterrows():
        uid = p["user_id"]
        if only_users and uid not in only_users:
            continue
        email = f"{uid.lower()}@demo.local"
        if db.scalar(select(User).where(User.email == email)):
            continue
        user = User(email=email, password_hash=pw_hash, full_name=f"{uid} demo account",
                    profile=p["profile"], monthly_income_base=float(p["monthly_income_base_zmw"]))
        db.add(user)
        db.flush()
        rows = txns[txns["user_id"] == uid]
        if ext is not None:  # synthetic Jul-Nov 2026 extension; reported results use the original data only
            rows = pd.concat([rows, ext[ext["user_id"] == uid]], ignore_index=True)
        db.bulk_save_objects([
            Transaction(
                user_id=user.id, date=r.date.date(), merchant=str(r.merchant_clean or ""),
                description=str(r.description) if pd.notna(r.description) else "",
                type=r.type, amount=float(r.amount),
                category=None if r.type == "income" else r.category_final,
                category_source=SOURCE_MAP.get(getattr(r, "category_source", "original"), "user")
                if isinstance(getattr(r, "category_source", None), str) else "user",
                flagged_anomaly=bool(r.flagged_anomaly),
            ) for r in rows.itertuples()
        ])
        created += 1
    db.commit()
    return {"users_created": created}


if __name__ == "__main__":
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        print(seed(db))
