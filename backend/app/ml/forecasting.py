"""Monthly aggregation and next-month forecast (Notebooks 1-3).

Forecast rule = the Notebook 2 winner: seasonal naive ("same month last year"),
with Notebook 3's cold-start fallback (mean of the last 3 months) when there is
no figure for that month a year ago.
"""
import datetime as dt

import pandas as pd

from .. import config


def month_start(d: dt.date) -> dt.date:
    return d.replace(day=1)


def add_months(d: dt.date, n: int) -> dt.date:
    idx = d.year * 12 + (d.month - 1) + n
    return dt.date(idx // 12, idx % 12 + 1, 1)


def monthly_grid(expenses: list[tuple[dt.date, str, float]]) -> pd.DataFrame:
    """Rows of (date, category, amount) -> wide table: index=month, columns=category.

    Months with no spend are filled with 0 between the user's first and latest
    month, exactly like the notebook's user x category x month grid.
    """
    if not expenses:
        return pd.DataFrame()
    df = pd.DataFrame(expenses, columns=["date", "category", "amount"])
    df = df[df["category"] != config.NEEDS_REVIEW]
    if df.empty:
        return pd.DataFrame()
    df["month"] = df["date"].map(month_start)
    wide = df.pivot_table(index="month", columns="category", values="amount",
                          aggfunc="sum", fill_value=0.0)
    full = [add_months(wide.index.min(), i) for i in range(
        (wide.index.max().year - wide.index.min().year) * 12
        + wide.index.max().month - wide.index.min().month + 1)]
    return wide.reindex(full, fill_value=0.0).sort_index()


def forecast_month(grid: pd.DataFrame, target: dt.date) -> dict[str, dict]:
    """Forecast every category in the grid for `target` (first day of a month).

    Returns {category: {"forecast", "source", "last_month", "hist_avg"}}.
    """
    out: dict[str, dict] = {}
    if grid.empty:
        return out
    year_ago = add_months(target, -12)
    prev = add_months(target, -1)
    for cat in grid.columns:
        s = grid[cat]
        if year_ago in s.index:
            fc, src = float(s.loc[year_ago]), "seasonal_naive"
        else:
            fc, src = float(s.tail(3).mean()), "roll3_fallback"
        out[cat] = {
            "forecast": round(fc, 2),
            "source": src,
            "last_month": round(float(s.loc[prev]) if prev in s.index else 0.0, 2),
            "hist_avg": float(s.tail(config.HISTORY_WINDOW_MONTHS).mean()),
        }
    return out
