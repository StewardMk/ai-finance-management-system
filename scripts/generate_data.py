"""
Synthetic personal-finance data generator
Project: AI-Powered Personal Financial Management System for Expense Prediction
         and Budget Optimization

Creates 6 different user profiles x 30 months of transactions in Zambian Kwacha (ZMW).
The data is deliberately imperfect (messy merchant names, missing categories,
duplicates, outliers) so the cleaning / categorisation stage is a real task.

Run:  python generate_data.py
Out:  synthetic_transactions.csv, user_profiles.csv
"""
import numpy as np
import pandas as pd

rng = np.random.default_rng(42)          # fixed seed -> reproducible dataset
START = "2024-01-01"
MONTHS = 30                              # Jan 2024 -> Jun 2026

# ---------------------------------------------------------------- categories
# category -> list of (clean merchant name, [messy variants seen on statements])
MERCHANTS = {
    "Groceries": [
        ("Shoprite", ["SHOPRITE", "Shoprite Manda Hill", "SHOPRITE CHOMA", "shoprite"]),
        ("Pick n Pay", ["PICK N PAY", "PnP Cairo Rd", "Pick n Pay Kitwe"]),
        ("Choppies", ["CHOPPIES", "Choppies Supermarket", "choppies lus"]),
        ("Local Market", ["Soweto Market", "Kamwala mkt", "market veg", "Chisokone Market"]),
    ],
    "Transport": [
        ("Bolt", ["BOLT RIDE", "Bolt", "bolt trip"]),
        ("Fuel", ["Puma Energy", "TOTAL Kabulonga", "Engen", "fuel stop"]),
        ("Minibus", ["minibus fare", "Bus fare", "taxi"]),
    ],
    "Utilities": [
        ("ZESCO", ["ZESCO PREPAID", "Zesco units", "ZESCO Ltd"]),
        ("Water", ["LWSC Water", "Lusaka Water", "NWASCO bill"]),
    ],
    "Airtime & Data": [
        ("Airtel", ["AIRTEL AIRTIME", "Airtel Data Bundle", "airtel"]),
        ("MTN", ["MTN BUNDLE", "MTN airtime", "mtn zambia"]),
        ("Zamtel", ["Zamtel data", "ZAMTEL"]),
    ],
    "Rent & Housing": [
        ("Rent", ["RENT PAYMENT", "House rent", "landlord", "rent - mr banda"]),
    ],
    "Education": [
        ("School/College Fees", ["Tuition fees", "School fees", "DMI Fees", "exam fee"]),
        ("Books & Stationery", ["Bookshop", "stationery", "printing"]),
    ],
    "Health": [
        ("Pharmacy", ["Pharmacy", "Medplus", "clinic fee", "Health Centre"]),
    ],
    "Entertainment & Eating Out": [
        ("Restaurants", ["Hungry Lion", "KFC Manda Hill", "Debonairs", "Nandos", "takeaway"]),
        ("Leisure", ["Cinema", "DStv", "GOtv", "Showmax"]),
    ],
    "Personal & Other": [
        ("Personal Care", ["Barber", "Salon", "hair"]),
        ("Miscellaneous", ["misc", "cash withdrawal", "ATM", "Other"]),
    ],
    "Savings & Family Support": [
        ("Family Support", ["sent to mum", "Family support", "Mobile money transfer"]),
        ("Savings", ["Savings", "Susu group", "chilimba"]),
    ],
}

# ------------------------------------------------------------ user personas
# monthly base amounts in ZMW (illustrative, not official statistics)
PERSONAS = {
    "U01": dict(kind="Student (part-time)", income=3500, pay_day=25,
                base={"Groceries": 900, "Transport": 400, "Utilities": 150,
                      "Airtime & Data": 250, "Rent & Housing": 1200, "Education": 300,
                      "Health": 80, "Entertainment & Eating Out": 350,
                      "Personal & Other": 150, "Savings & Family Support": 200}),
    "U02": dict(kind="Graduate employee", income=9500, pay_day=28,
                base={"Groceries": 1800, "Transport": 1100, "Utilities": 450,
                      "Airtime & Data": 400, "Rent & Housing": 3200, "Education": 200,
                      "Health": 250, "Entertainment & Eating Out": 900,
                      "Personal & Other": 400, "Savings & Family Support": 1000}),
    "U03": dict(kind="Family breadwinner", income=14000, pay_day=30,
                base={"Groceries": 3200, "Transport": 1800, "Utilities": 900,
                      "Airtime & Data": 550, "Rent & Housing": 4500, "Education": 1500,
                      "Health": 600, "Entertainment & Eating Out": 700,
                      "Personal & Other": 500, "Savings & Family Support": 1500}),
    "U04": dict(kind="Small business owner (irregular income)", income=8000, pay_day=None,
                base={"Groceries": 2000, "Transport": 1500, "Utilities": 600,
                      "Airtime & Data": 500, "Rent & Housing": 2800, "Education": 400,
                      "Health": 300, "Entertainment & Eating Out": 600,
                      "Personal & Other": 350, "Savings & Family Support": 800}),
    "U05": dict(kind="Young professional (high spender)", income=11000, pay_day=27,
                base={"Groceries": 1500, "Transport": 1400, "Utilities": 400,
                      "Airtime & Data": 450, "Rent & Housing": 3800, "Education": 150,
                      "Health": 200, "Entertainment & Eating Out": 2200,
                      "Personal & Other": 900, "Savings & Family Support": 500}),
    "U06": dict(kind="Careful saver", income=7000, pay_day=26,
                base={"Groceries": 1300, "Transport": 500, "Utilities": 350,
                      "Airtime & Data": 250, "Rent & Housing": 2200, "Education": 250,
                      "Health": 150, "Entertainment & Eating Out": 250,
                      "Personal & Other": 150, "Savings & Family Support": 1400}),
}

# Calibrate each persona's average spending to a target share of income, so the
# data is realistic: savers spend well below income, students run tight, and
# seasonal spikes (December, school terms) occasionally push a month over budget.
SPEND_RATIO = {"U01": 0.90, "U02": 0.82, "U03": 0.85,
               "U04": 0.84, "U05": 0.90, "U06": 0.68}
for _uid, _p in PERSONAS.items():
    _scale = _p["income"] * SPEND_RATIO[_uid] / sum(_p["base"].values())
    _p["base"] = {k: v * _scale for k, v in _p["base"].items()}

# --------------------------------------------------- seasonality per category
def season_factor(cat, month):
    """Real-life patterns: festive December, school terms, cold/hot season power use."""
    f = 1.0
    if month == 12:                                   # festive season
        f *= {"Groceries": 1.30, "Entertainment & Eating Out": 1.60,
              "Transport": 1.20, "Savings & Family Support": 1.40}.get(cat, 1.0)
    if month in (1, 5, 9) and cat == "Education":     # start of school/college terms
        f *= 2.6
    if month in (6, 7, 8) and cat == "Utilities":     # cold season heating
        f *= 1.25
    if month in (10, 11) and cat == "Utilities":      # hot season cooling
        f *= 1.15
    if month == 1:                                    # post-festive squeeze
        f *= {"Entertainment & Eating Out": 0.7}.get(cat, 1.0)
    return f

# how many separate transactions per month (each category is split into events)
EVENTS = {"Groceries": (6, 12), "Transport": (10, 25), "Utilities": (1, 3),
          "Airtime & Data": (3, 8), "Rent & Housing": (1, 1), "Education": (1, 3),
          "Health": (0, 3), "Entertainment & Eating Out": (4, 10),
          "Personal & Other": (2, 6), "Savings & Family Support": (1, 4)}

# Vague descriptions that could belong to ANY category (mobile-money and card
# statements often say nothing useful). ~14% of expenses get one of these, so the
# categoriser cannot rely on the text alone and must also use the amount.
GENERIC_DESCRIPTIONS = ["MOBILE MONEY PAYMENT", "POS PURCHASE", "PAYMENT", "TRANSFER OUT",
                        "cash payment", "Airtel Money", "MTN MoMo payment", "Payment ref",
                        "misc payment", "ATM WITHDRAWAL"]

def messy_description(cat):
    clean, variants = MERCHANTS[cat][rng.integers(len(MERCHANTS[cat]))]
    if rng.random() < 0.14:
        return clean, str(rng.choice(GENERIC_DESCRIPTIONS))
    desc = rng.choice(variants)
    # extra noise: random reference numbers / casing / trailing spaces
    if rng.random() < 0.25:
        desc += f" {rng.integers(1000, 99999)}"
    if rng.random() < 0.10:
        desc = desc.upper()
    if rng.random() < 0.08:
        desc = " " + desc + "  "
    return clean, desc

rows = []
dates = pd.date_range(START, periods=MONTHS, freq="MS")

for uid, p in PERSONAS.items():
    # gentle inflation + user-specific drift so trends are learnable
    drift = rng.normal(0.004, 0.002)
    for m_idx, month_start in enumerate(dates):
        trend = (1 + drift) ** m_idx
        month = month_start.month
        days_in_month = month_start.days_in_month

        # ---------------- income
        if p["pay_day"]:
            inc = p["income"] * trend * rng.normal(1.0, 0.02)
            rows.append([uid, month_start.replace(day=min(p["pay_day"], days_in_month)),
                         "Salary", "SALARY CREDIT", "Income", round(inc, 2), "income"])
        else:  # irregular business income: 2-5 deposits, uneven
            n = rng.integers(2, 6)
            total = p["income"] * trend * rng.normal(1.0, 0.25)
            splits = rng.dirichlet(np.ones(n)) * total
            for s in splits:
                d = month_start + pd.Timedelta(days=int(rng.integers(0, days_in_month)))
                rows.append([uid, d, "Business Sales", "MOBILE MONEY DEPOSIT", "Income",
                             round(s, 2), "income"])

        # ---------------- expenses
        for cat, base in p["base"].items():
            target = base * trend * season_factor(cat, month) * rng.normal(1.0, 0.10)
            lo, hi = EVENTS[cat]
            n_events = int(rng.integers(lo, hi + 1))
            if n_events == 0:
                continue
            shares = rng.dirichlet(np.ones(n_events) * 2.0) * target
            for s in shares:
                clean, desc = messy_description(cat)
                if cat == "Rent & Housing":
                    day = 1 + int(rng.integers(0, 5))          # rent early in month
                else:
                    day = 1 + int(rng.integers(0, days_in_month))
                rows.append([uid, month_start.replace(day=day), clean, desc, cat,
                             round(float(s), 2), "expense"])

df = pd.DataFrame(rows, columns=["user_id", "date", "merchant_clean",
                                 "description", "category", "amount", "type"])
df = df.sort_values(["user_id", "date"]).reset_index(drop=True)

# ------------------------------------------------ inject realistic data problems
n = len(df)
exp_idx = df.index[df["type"] == "expense"]

# 1) missing categories (~6% of expenses) -> the model must categorise these
miss = rng.choice(exp_idx, size=int(0.06 * len(exp_idx)), replace=False)
df.loc[miss, "category"] = np.nan

# 2) missing descriptions (~2%)
miss_d = rng.choice(df.index, size=int(0.02 * n), replace=False)
df.loc[miss_d, "description"] = np.nan

# 3) duplicated rows (~1%)
dups = df.sample(frac=0.01, random_state=1)
df = pd.concat([df, dups]).sort_values(["user_id", "date"]).reset_index(drop=True)

# 4) one-off unusual spikes (~0.7% of expenses) -> anomalies to detect
exp_idx = df.index[df["type"] == "expense"]
spike = rng.choice(exp_idx, size=int(0.007 * len(exp_idx)), replace=False)
df.loc[spike, "amount"] = (df.loc[spike, "amount"] * rng.uniform(4, 9, len(spike))).round(2)
df["is_injected_anomaly"] = False
df.loc[spike, "is_injected_anomaly"] = True

# 5) a few missing amounts (~0.5%)
miss_a = rng.choice(df.index, size=int(0.005 * len(df)), replace=False)
df.loc[miss_a, "amount"] = np.nan

df["currency"] = "ZMW"
df.insert(0, "transaction_id", [f"T{i:06d}" for i in range(1, len(df) + 1)])
df.to_csv("synthetic_transactions.csv", index=False)

pd.DataFrame([{"user_id": k, "profile": v["kind"], "monthly_income_base_zmw": v["income"]}
              for k, v in PERSONAS.items()]).to_csv("user_profiles.csv", index=False)

print(f"Rows: {len(df):,}  |  Users: {df.user_id.nunique()}  |  "
      f"{df.date.min().date()} -> {df.date.max().date()}")
print("Written: synthetic_transactions.csv, user_profiles.csv")
