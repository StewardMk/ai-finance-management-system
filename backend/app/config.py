"""Central settings. Everything tunable lives here so the notebooks' constants
(thresholds, trims) have exactly one home in the backend."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{BASE_DIR / 'finance.db'}")
# Hosted Postgres (Supabase) hands out "postgresql://" or "postgres://" URLs; pin the
# psycopg2 driver (the one in requirements.txt) so every machine behaves the same.
for _prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(_prefix):
        DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len(_prefix):]
        break
# On Postgres the app's tables live in their own schema so they never mix with
# anything else in the same database. Ignored for SQLite.
DB_SCHEMA = os.environ.get("DB_SCHEMA", "finance")

# Auth. The default key is for local development only; set SECRET_KEY in any
# real deployment.
_DEV_SECRET = "dev-only-change-me-please-0123456789"
SECRET_KEY = os.environ.get("SECRET_KEY", _DEV_SECRET)
# Render sets RENDER=true automatically; APP_ENV=production works anywhere else.
IS_PRODUCTION = os.environ.get("APP_ENV", "").lower() == "production" or bool(os.environ.get("RENDER"))
if IS_PRODUCTION and (SECRET_KEY == _DEV_SECRET or len(SECRET_KEY) < 32):
    raise RuntimeError("SECRET_KEY must be set to a random value of at least 32 characters in production.")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = int(os.environ.get("ACCESS_TOKEN_MINUTES", "60"))
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_BYTES = 72            # bcrypt cannot use more than 72 bytes
# Login throttling: after this many failed attempts for one account, lock it for a while.
LOGIN_MAX_FAILURES = 8
LOGIN_WINDOW_SECONDS = 15 * 60
LOGIN_LOCKOUT_SECONDS = 15 * 60
# Sanity limits on money and dates.
MAX_AMOUNT = 1_000_000_000.0
MIN_AMOUNT = 0.01
EARLIEST_DATE_YEAR = 2000

# CORS: comma-separated origins, "*" for development.
CORS_ORIGINS = os.environ.get("CORS_ORIGINS", "*").split(",")

# --- Values carried over from the notebooks -------------------------------
CATEGORY_CONF_THRESHOLD = 0.60      # Notebook 1: below this -> "Needs review"
ANOMALY_Z_THRESHOLD = 2.5           # Notebook 1: robust z-score cut-off
ANOMALY_MIN_HISTORY = 5             # live check needs this many past expenses in the group

CATEGORIES = [
    "Rent & Housing", "Groceries", "Transport", "Savings & Family Support",
    "Education", "Utilities", "Entertainment & Eating Out", "Airtime & Data",
    "Personal & Other", "Health",
]
NEEDS_REVIEW = "Needs review"

# Notebook 3: (elasticity band, trim fraction applied to the 6-month average)
ELASTICITY = {
    "Rent & Housing":             ("fixed", 0.00),
    "Education":                  ("fixed", 0.00),
    "Savings & Family Support":   ("fixed", 0.00),
    "Groceries":                  ("medium", 0.05),
    "Transport":                  ("medium", 0.05),
    "Utilities":                  ("medium", 0.05),
    "Airtime & Data":             ("medium", 0.05),
    "Health":                     ("medium", 0.05),
    "Entertainment & Eating Out": ("discretionary", 0.15),
    "Personal & Other":           ("discretionary", 0.15),
}
HISTORY_WINDOW_MONTHS = 6

DATA_DIR = BASE_DIR / "data"
ARTIFACT_DIR = BASE_DIR / "artifacts"
