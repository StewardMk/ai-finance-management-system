"""Transaction categoriser (Notebook 1): TF-IDF character n-grams + log-amount,
fed to Logistic Regression. Trained offline, saved with joblib, loaded once."""
import threading

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .. import config
from .text import clean_text

ARTIFACT = config.ARTIFACT_DIR / "categoriser.joblib"
_lock = threading.Lock()
_model = None


def train(csv_path=None, save: bool = True):
    """Train on every transaction that has a user-supplied category."""
    csv_path = csv_path or (config.DATA_DIR / "clean_transactions.csv")
    df = pd.read_csv(csv_path)
    df = df[(df["type"] == "expense") & df["category"].notna()].copy()
    df["desc_clean"] = df["description"].map(clean_text)
    df = df[df["desc_clean"] != ""]
    df["log_amt"] = np.log(df["amount"])

    features = ColumnTransformer([
        ("text", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4)), "desc_clean"),
        ("amount", StandardScaler(), ["log_amt"]),
    ])
    model = make_pipeline(features, LogisticRegression(max_iter=2000))
    model.fit(df[["desc_clean", "log_amt"]], df["category"])

    if save:
        config.ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
        joblib.dump(model, ARTIFACT)
    return model


def get_model():
    """Load the saved model, training it first if the artifact does not exist yet."""
    global _model
    if _model is None:
        with _lock:
            if _model is None:
                _model = joblib.load(ARTIFACT) if ARTIFACT.exists() else train()
    return _model


def predict(description: str, amount: float) -> tuple[str, float, str]:
    """Return (category, confidence, source). Low confidence -> 'Needs review'."""
    text = clean_text(description)
    if not text or amount <= 0:
        return config.NEEDS_REVIEW, 0.0, "needs_review"
    model = get_model()
    X = pd.DataFrame({"desc_clean": [text], "log_amt": [float(np.log(amount))]})
    probs = model.predict_proba(X)[0]
    i = int(probs.argmax())
    conf = float(probs[i])
    if conf >= config.CATEGORY_CONF_THRESHOLD:
        return str(model.classes_[i]), conf, "predicted"
    return config.NEEDS_REVIEW, conf, "needs_review"


if __name__ == "__main__":
    train()
    print("Saved", ARTIFACT)
