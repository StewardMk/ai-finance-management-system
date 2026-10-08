"""Central settings. Everything tunable lives here so the notebooks' constants
(thresholds, trims) have exactly one home in the backend."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{BASE_DIR / 'finance.db'}")

# Auth. The default key is for local development only; set SECRET_KEY in any
# real deployment.
SECRET_KEY = os.environ.get("SECRET_KEY", "dev-only-change-me-please-0123456789")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = int(os.environ.get("ACCESS_TOKEN_MINUTES", "60"))
MIN_PASSWORD_LENGTH = 8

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
