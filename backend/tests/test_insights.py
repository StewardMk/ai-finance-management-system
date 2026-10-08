import csv
from pathlib import Path

import pandas as pd
import pytest

DATA = Path(__file__).resolve().parents[1] / "data"


def notebook3_rows(user="U03"):
    with open(DATA / "budget_recommendations.csv") as f:
        return {r["category"]: r for r in csv.DictReader(f) if r["user_id"] == user}


# ---- the backend must reproduce Notebook 3 exactly ----
def test_recommendations_match_notebook3_for_seeded_user(client, u03):
    j = client.get("/api/recommendations", headers=u03).json()
    assert j["month"] == "2026-07"
    expected = notebook3_rows("U03")
    got = {i["category"]: i for i in j["items"]}
    assert set(got) == set(expected)
    for cat, e in expected.items():
        g = got[cat]
        assert g["forecastNextMonth"] == pytest.approx(float(e["forecast"]), abs=0.011), cat
        assert g["budget"] == pytest.approx(float(e["budget"]), abs=0.011), cat
        assert g["variance"] == pytest.approx(float(e["variance"]), abs=0.02), cat
        assert g["isOverBudget"] == (e["is_over_budget"] == "True"), cat
        assert g["recommendation"] == e["recommendation"], cat
        assert g["budgetSource"] == "suggested"


def test_summary_matches_notebook3(client, u03):
    j = client.get("/api/recommendations", headers=u03).json()
    with open(DATA / "budget_recommendations_summary.csv") as f:
        exp = {r["user_id"]: r["summary"] for r in csv.DictReader(f)}
    assert j["summary"] == exp["U03"]


def test_other_seeded_user_also_matches(client, u01):
    j = client.get("/api/recommendations", headers=u01).json()
    for cat, e in notebook3_rows("U01").items():
        g = next(i for i in j["items"] if i["category"] == cat)
        assert g["forecastNextMonth"] == pytest.approx(float(e["forecast"]), abs=0.011)
        assert g["budget"] == pytest.approx(float(e["budget"]), abs=0.011)


def test_items_sorted_most_over_first(client, u03):
    items = client.get("/api/recommendations", headers=u03).json()["items"]
    v = [i["variance"] for i in items]
    assert v == sorted(v, reverse=True)


# ---- forecast endpoint ----
def test_forecast_shape_and_totals(client, u03):
    j = client.get("/api/forecast", headers=u03).json()
    assert j["month"] == "2026-07"
    assert len(j["items"]) == 10
    assert set(j["items"][0]) == {"category", "lastMonthSpend", "forecastNextMonth", "budget",
                                  "variance", "variancePct", "isOverBudget"}
    assert j["totalForecast"] == pytest.approx(sum(i["forecastNextMonth"] for i in j["items"]), abs=0.05)
    assert j["totalForecast"] == pytest.approx(11494.45, abs=0.5)      # Notebook 3 U03 total


def test_last_month_spend_is_real_june_actuals(client, u03):
    items = {i["category"]: i for i in client.get("/api/forecast", headers=u03).json()["items"]}
    assert items["Rent & Housing"]["lastMonthSpend"] == pytest.approx(3194.91, abs=0.01)
    assert items["Groceries"]["lastMonthSpend"] == pytest.approx(2853.83, abs=0.01)


def test_forecast_for_other_months(client, u03):
    j = client.get("/api/forecast?month=2026-01", headers=u03).json()
    assert j["month"] == "2026-01" and j["items"]


@pytest.mark.parametrize("bad", ["2026-13", "July", "2026-7", "26-01"])
def test_bad_month_rejected(client, u03, bad):
    assert client.get(f"/api/forecast?month={bad}", headers=u03).status_code == 422


# ---- monthly totals ----
def test_monthly_total_matches_source_data(client, u03):
    j = client.get("/api/spend/monthly-total?months=6", headers=u03).json()
    assert [m["month"] for m in j] == ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"]
    assert [m["label"] for m in j][0] == "Jan"
    df = pd.read_csv(DATA / "clean_transactions.csv", parse_dates=["date"])
    df = df[(df.user_id == "U03") & (df.type == "expense")]
    for m in j:
        want = df[df.date.dt.strftime("%Y-%m") == m["month"]].amount.sum()
        assert m["value"] == pytest.approx(want, abs=0.05)


def test_monthly_total_bounds(client, u03):
    assert client.get("/api/spend/monthly-total?months=0", headers=u03).status_code == 422
    assert client.get("/api/spend/monthly-total?months=37", headers=u03).status_code == 422
    assert len(client.get("/api/spend/monthly-total?months=12", headers=u03).json()) == 12


# ---- live: new transactions change the forecast ----
def test_forecast_reacts_to_new_data(client, u03):
    before = {i["category"]: i for i in client.get("/api/forecast", headers=u03).json()["items"]}
    client.post("/api/transactions", headers=u03, json={
        "date": "2026-07-05", "amount": 100, "category": "Groceries", "description": "Shoprite"})
    after = client.get("/api/forecast", headers=u03).json()
    assert after["month"] == "2026-08"      # data now reaches July, so the next month is August
    assert {i["category"] for i in after["items"]} == set(before)


# ---- brand-new user (cold start) ----
def test_new_user_with_no_data_gets_empty_but_valid_responses(client, new_user):
    assert client.get("/api/forecast", headers=new_user).json()["items"] == []
    rec = client.get("/api/recommendations", headers=new_user).json()
    assert rec["items"] == [] and "Add a few months" in rec["summary"]
    assert client.get("/api/spend/monthly-total", headers=new_user).json() == []


def test_cold_start_uses_rolling_average_fallback(client, new_user):
    for month, amt in (("2026-03", 100), ("2026-04", 200), ("2026-05", 300)):
        client.post("/api/transactions", headers=new_user, json={
            "date": f"{month}-10", "amount": amt, "category": "Groceries"})
    item = client.get("/api/recommendations", headers=new_user).json()["items"][0]
    assert item["forecastSource"] == "roll3_fallback"
    assert item["forecastNextMonth"] == pytest.approx(200.0)       # mean(100,200,300)
    assert item["lastMonthSpend"] == pytest.approx(300.0)


def test_seasonal_naive_used_when_a_year_of_history_exists(client, new_user):
    for month, amt in (("2025-06", 111), ("2025-07", 222), ("2025-08", 333), ("2026-06", 400)):
        client.post("/api/transactions", headers=new_user, json={
            "date": f"{month}-10", "amount": amt, "category": "Groceries"})
    j = client.get("/api/recommendations?month=2026-07", headers=new_user).json()
    g = next(i for i in j["items"] if i["category"] == "Groceries")
    assert g["forecastSource"] == "seasonal_naive"
    assert g["forecastNextMonth"] == pytest.approx(222.0)           # July 2025


def test_needs_review_spend_is_not_forecast(client, new_user):
    client.post("/api/transactions", headers=new_user, json={"date": "2026-05-10", "amount": 20, "description": "xkcd plmq"})
    client.post("/api/transactions", headers=new_user, json={"date": "2026-05-11", "amount": 50, "category": "Health"})
    cats = [i["category"] for i in client.get("/api/forecast", headers=new_user).json()["items"]]
    assert cats == ["Health"]
