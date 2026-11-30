"""Extend the six demo accounts with more recent months (Jul 2026 -> today).

Why a separate script: scripts/generate_data.py produced the dataset that every
reported result (categoriser, forecast comparison) is based on. Re-running it
with more months would change every random draw and therefore every reported
number. This script reuses its personas, seasonality and merchant lists but draws
from its OWN random seed, so the original dataset and results stay untouched.

Run:  python scripts/extend_demo_data.py [YYYY-MM-DD]   (cut-off date, default: today)
Out:  data/demo_extension_2026-07_onwards.csv  (loaded by app/seed.py for fresh seeds)
"""
import datetime as dt
import pathlib
import sys

import numpy as np
import pandas as pd

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT / "backend"))
from app.ml.anomaly import is_anomalous  # noqa: E402  (same rule the live API uses)

# Reuse personas / season_factor / EVENTS / messy_description from the generator
# without running its data-building part.
src = (HERE / "generate_data.py").read_text()
ns: dict = {}
exec(compile(src.split("rows = []")[0], "generate_data(head)", "exec"), ns)
ns["rng"] = rng = np.random.default_rng(2026)      # separate seed -> original data untouched
PERSONAS, season_factor, EVENTS, messy = ns["PERSONAS"], ns["season_factor"], ns["EVENTS"], ns["messy_description"]

cutoff = pd.Timestamp(sys.argv[1]) if len(sys.argv) > 1 else pd.Timestamp(dt.date.today())
months = pd.date_range("2026-07-01", cutoff, freq="MS")
hist = pd.read_csv(ROOT / "data" / "clean_transactions.csv", parse_dates=["date"])

rows = []
for uid, p in PERSONAS.items():
    drift = float(rng.normal(0.004, 0.002))
    for k, ms in enumerate(months):
        m_idx = 30 + k                              # the original data covers months 0..29
        trend = (1 + drift) ** m_idx
        dim = ms.days_in_month
        if p["pay_day"]:
            inc = p["income"] * trend * rng.normal(1.0, 0.02)
            rows.append([uid, ms.replace(day=min(p["pay_day"], dim)), "Salary", "SALARY CREDIT", "Income", round(float(inc), 2), "income"])
        else:
            n = int(rng.integers(2, 6))
            total = p["income"] * trend * rng.normal(1.0, 0.25)
            for s in rng.dirichlet(np.ones(n)) * total:
                d = ms + pd.Timedelta(days=int(rng.integers(0, dim)))
                rows.append([uid, d, "Business Sales", "MOBILE MONEY DEPOSIT", "Income", round(float(s), 2), "income"])
        for cat, base in p["base"].items():
            target = base * trend * season_factor(cat, ms.month) * rng.normal(1.0, 0.10)
            lo, hi = EVENTS[cat]
            n_ev = int(rng.integers(lo, hi + 1))
            if n_ev == 0:
                continue
            for s in rng.dirichlet(np.ones(n_ev) * 2.0) * target:
                clean, desc = messy(cat)
                day = 1 + int(rng.integers(0, 5)) if cat == "Rent & Housing" else 1 + int(rng.integers(0, dim))
                rows.append([uid, ms.replace(day=day), clean, desc, cat, round(float(s), 2), "expense"])

df = pd.DataFrame(rows, columns=["user_id", "date", "merchant_clean", "description", "category_final", "amount", "type"])
df = df[df["date"] <= cutoff].copy()                # the current month is only part-way through
exp = df.index[df["type"] == "expense"]
spike = rng.choice(exp, size=max(1, int(0.007 * len(exp))), replace=False)   # a few unusual spends to flag
df.loc[spike, "amount"] = (df.loc[spike, "amount"] * rng.uniform(4, 9, len(spike))).round(2)
df = df.sort_values(["user_id", "date"]).reset_index(drop=True)

# Flag with the live rule, comparing each expense with the user's earlier ones in the category.
flags = []
seen: dict = {}
for r in hist[hist["type"] == "expense"].itertuples():
    seen.setdefault((r.user_id, r.category_final), []).append(r.amount)
for r in df.itertuples():
    if r.type == "expense":
        key = (r.user_id, r.category_final)
        flags.append(bool(is_anomalous(r.amount, seen.get(key, []))))
        seen.setdefault(key, []).append(r.amount)
    else:
        flags.append(False)
df["flagged_anomaly"] = flags
df["description"] = df["description"].str.strip()
df["date"] = df["date"].dt.date
out = ROOT / "data" / "demo_extension_2026-07_onwards.csv"
df.to_csv(out, index=False)
print(f"{len(df)} rows, {df.date.min()} -> {df.date.max()}, flagged {int(df.flagged_anomaly.sum())}")
print(df.groupby("user_id").size().to_string())
