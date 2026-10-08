"""Anomaly check (Notebook 1): robust z-score on log(amount) within the user's own
history for that category, using median and MAD so one spike does not distort
the yardstick."""
import numpy as np

from .. import config


def is_anomalous(amount: float, past_amounts: list[float]) -> bool:
    """Compare a new amount to the user's earlier amounts in the same category.

    Needs ANOMALY_MIN_HISTORY past expenses; with less history there is no
    reliable 'normal' yet, so nothing is flagged.
    """
    if amount <= 0 or len(past_amounts) < config.ANOMALY_MIN_HISTORY:
        return False
    logs = np.log(np.asarray(past_amounts, dtype=float))
    med = float(np.median(logs))
    mad = float(np.median(np.abs(logs - med))) * 1.4826
    if mad == 0:
        return False
    z = (np.log(amount) - med) / mad
    return bool(z > config.ANOMALY_Z_THRESHOLD)
