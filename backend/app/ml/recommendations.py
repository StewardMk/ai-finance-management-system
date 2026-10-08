"""Budget optimisation + recommendations (Notebook 3), as explicit, readable rules."""
from .. import config


def suggested_budget(category: str, hist_avg: float) -> float:
    _, trim = config.ELASTICITY.get(category, ("medium", 0.05))
    return round(hist_avg * (1 - trim), 2)


def band(category: str) -> str:
    return config.ELASTICITY.get(category, ("medium", 0.05))[0]


def message(category: str, forecast: float, budget: float, variance_pct: float,
            is_over: bool, budget_source: str) -> str:
    if is_over:
        if band(category) == "fixed":
            return (f"{category} is forecast to run {variance_pct:.0f}% over budget "
                    f"(K{forecast:.0f} vs K{budget:.0f}). This is a fixed commitment, so consider "
                    f"reviewing whether the budget itself needs updating rather than cutting spend here.")
        return (f"{category} is forecast to run {variance_pct:.0f}% over budget "
                f"(K{forecast:.0f} vs K{budget:.0f}). Consider trimming discretionary spend here, "
                f"or reviewing whether the budget itself needs updating.")
    return f"{category} is forecast at K{forecast:.0f}, comfortably within the K{budget:.0f} budget."


def build_items(forecasts: dict[str, dict], user_budgets: dict[str, float]) -> list[dict]:
    """Merge forecasts with budgets (user-set wins, otherwise suggested)."""
    cats = set(forecasts) | set(user_budgets)
    items = []
    for cat in cats:
        f = forecasts.get(cat, {"forecast": 0.0, "source": "no_history",
                                "last_month": 0.0, "hist_avg": 0.0})
        if cat in user_budgets:
            budget, bsrc = round(user_budgets[cat], 2), "user"
        else:
            budget, bsrc = suggested_budget(cat, f["hist_avg"]), "suggested"
        variance = round(f["forecast"] - budget, 2)
        pct = round(variance / budget * 100, 1) if budget > 0 else 0.0
        over = variance > 0
        items.append({
            "category": cat,
            "lastMonthSpend": f["last_month"],
            "forecastNextMonth": f["forecast"],
            "budget": budget,
            "budgetSource": bsrc,
            "forecastSource": f["source"],
            "elasticityBand": band(cat),
            "variance": variance,
            "variancePct": pct,
            "isOverBudget": over,
            "recommendation": message(cat, f["forecast"], budget, pct, over, bsrc),
        })
    items.sort(key=lambda i: i["variance"], reverse=True)
    return items


def summary(items: list[dict]) -> str:
    over = [i for i in items if i["isOverBudget"]]
    if not items:
        return "Add a few months of transactions to see forecasts and budget advice."
    if not over:
        return "You're forecast to stay within budget next month across all categories."
    return (f"{len(over)} of {len(items)} categories are forecast to run over budget next month, "
            f"totalling K{sum(i['variance'] for i in over):.0f} over.")
