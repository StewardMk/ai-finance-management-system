import pytest


def groceries(client, headers):
    return next(i for i in client.get("/api/recommendations", headers=headers).json()["items"]
                if i["category"] == "Groceries")


def test_starts_empty(client, u03):
    assert client.get("/api/budgets", headers=u03).json() == []


def test_user_budget_overrides_suggested_and_changes_advice(client, u03):
    base = groceries(client, u03)
    assert base["budgetSource"] == "suggested" and not base["isOverBudget"]

    tight = client.put("/api/budgets/Groceries", json={"amount": 1000}, headers=u03)
    assert tight.status_code == 200 and tight.json() == {"category": "Groceries", "amount": 1000.0}

    g = groceries(client, u03)
    assert g["budget"] == 1000.0 and g["budgetSource"] == "user"
    assert g["isOverBudget"] is True
    assert "over budget" in g["recommendation"] and "K1000" in g["recommendation"]
    assert "over budget" in client.get("/api/recommendations", headers=u03).json()["summary"]


def test_put_twice_updates_not_duplicates(client, u03):
    client.put("/api/budgets/Groceries", json={"amount": 1000}, headers=u03)
    client.put("/api/budgets/Groceries", json={"amount": 2000}, headers=u03)
    rows = client.get("/api/budgets", headers=u03).json()
    assert rows == [{"category": "Groceries", "amount": 2000.0}]


def test_delete_reverts_to_suggested(client, u03):
    base = groceries(client, u03)["budget"]
    client.put("/api/budgets/Groceries", json={"amount": 1000}, headers=u03)
    assert client.delete("/api/budgets/Groceries", headers=u03).status_code == 204
    g = groceries(client, u03)
    assert g["budgetSource"] == "suggested" and g["budget"] == pytest.approx(base)
    assert client.delete("/api/budgets/Groceries", headers=u03).status_code == 204   # idempotent


def test_validation(client, u03):
    assert client.put("/api/budgets/Groceries", json={"amount": -1}, headers=u03).status_code == 422
    assert client.put("/api/budgets/Groceries", json={}, headers=u03).status_code == 422
    assert client.put("/api/budgets/Gambling", json={"amount": 5}, headers=u03).status_code == 404
    assert client.delete("/api/budgets/Gambling", headers=u03).status_code == 404


def test_zero_budget_is_allowed_and_flags_any_forecast(client, u03):
    client.put("/api/budgets/Groceries", json={"amount": 0}, headers=u03)
    g = groceries(client, u03)
    assert g["budget"] == 0 and g["isOverBudget"] is True and g["variancePct"] == 0.0


def test_budgets_are_private_per_user(client, u01, u03):
    client.put("/api/budgets/Groceries", json={"amount": 1234}, headers=u03)
    assert client.get("/api/budgets", headers=u01).json() == []
    assert groceries(client, u01)["budgetSource"] == "suggested"


def test_budget_for_category_without_history_still_listed(client, new_user):
    client.post("/api/transactions", headers=new_user, json={
        "date": "2026-05-10", "amount": 50, "category": "Health"})
    client.put("/api/budgets/Education", json={"amount": 500}, headers=new_user)
    items = {i["category"]: i for i in client.get("/api/recommendations", headers=new_user).json()["items"]}
    assert items["Education"]["forecastNextMonth"] == 0.0 and items["Education"]["budget"] == 500.0
