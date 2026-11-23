"""Accounts, balances and transfers."""
import pytest

from tests.conftest import login


def acct(client, h, name="Airtel Money", kind="mobile_money", opening=0):
    r = client.post("/api/accounts", json={"name": name, "kind": kind, "opening_balance": opening}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def txn(client, h, **kw):
    body = {"date": "2026-07-02", "amount": 100, "type": "expense", "description": "Shoprite", **kw}
    r = client.post("/api/transactions", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def listing(client, h):
    return client.get("/api/accounts", headers=h).json()


def bal(client, h, account_id):
    return next(a["balance"] for a in listing(client, h)["accounts"] if a["id"] == account_id)


def test_new_user_has_no_accounts(client, new_user):
    j = listing(client, new_user)
    assert j["accounts"] == [] and j["totalBalance"] == 0


def test_balance_follows_income_and_expenses(client, new_user):
    a = acct(client, new_user, opening=1000)
    txn(client, new_user, amount=250, account_id=a["id"])
    txn(client, new_user, amount=400, type="income", account_id=a["id"])
    assert bal(client, new_user, a["id"]) == 1150


def test_total_balance_sums_all_accounts(client, new_user):
    a = acct(client, new_user, "Airtel Money", opening=300)
    b = acct(client, new_user, "Bank A", "bank", opening=700)
    assert listing(client, new_user)["totalBalance"] == 1000
    assert a["id"] != b["id"]


def test_transfer_moves_money_without_changing_total(client, new_user):
    a = acct(client, new_user, "Bank A", "bank", opening=1000)
    b = acct(client, new_user, "Airtel Money", opening=0)
    r = client.post("/api/transfers", json={"from_account_id": a["id"], "to_account_id": b["id"],
                                            "amount": 500, "date": "2026-07-03"}, headers=new_user)
    assert r.status_code == 201
    assert bal(client, new_user, a["id"]) == 500 and bal(client, new_user, b["id"]) == 500
    assert listing(client, new_user)["totalBalance"] == 1000


def test_transfer_is_not_spending_or_income(client, new_user):
    a = acct(client, new_user, "Bank A", "bank", opening=1000)
    b = acct(client, new_user, "Airtel Money")
    client.post("/api/transfers", json={"from_account_id": a["id"], "to_account_id": b["id"],
                                        "amount": 500, "date": "2026-07-03"}, headers=new_user)
    assert client.get("/api/transactions", headers=new_user).json() == []


def test_transfer_fee_is_a_real_expense(client, new_user):
    a = acct(client, new_user, "Bank A", "bank", opening=1000)
    b = acct(client, new_user, "Airtel Money")
    r = client.post("/api/transfers", json={"from_account_id": a["id"], "to_account_id": b["id"],
                                            "amount": 500, "fee": 5, "date": "2026-07-03"}, headers=new_user)
    assert r.json()["fee"] == 5
    assert bal(client, new_user, a["id"]) == 495 and bal(client, new_user, b["id"]) == 500
    fees = client.get("/api/transactions", headers=new_user).json()
    assert len(fees) == 1 and fees[0]["amount"] == 5 and fees[0]["type"] == "expense"


def test_deleting_a_transfer_restores_balances_and_removes_fee(client, new_user):
    a = acct(client, new_user, "Bank A", "bank", opening=1000)
    b = acct(client, new_user, "Airtel Money")
    t = client.post("/api/transfers", json={"from_account_id": a["id"], "to_account_id": b["id"],
                                            "amount": 500, "fee": 5, "date": "2026-07-03"},
                    headers=new_user).json()
    assert client.delete(f"/api/transfers/{t['id']}", headers=new_user).status_code == 204
    assert bal(client, new_user, a["id"]) == 1000 and bal(client, new_user, b["id"]) == 0
    assert client.get("/api/transactions", headers=new_user).json() == []


@pytest.mark.parametrize("body", [
    {"amount": 0}, {"amount": -5}, {"fee": -1}, {"amount": 1e12}, {"date": "1999-01-01"}])
def test_bad_transfer_rejected(client, new_user, body):
    a = acct(client, new_user, "A")
    b = acct(client, new_user, "B")
    good = {"from_account_id": a["id"], "to_account_id": b["id"], "amount": 10, "date": "2026-07-03"}
    assert client.post("/api/transfers", json={**good, **body}, headers=new_user).status_code == 422


def test_transfer_to_same_account_rejected(client, new_user):
    a = acct(client, new_user)
    r = client.post("/api/transfers", json={"from_account_id": a["id"], "to_account_id": a["id"],
                                            "amount": 10, "date": "2026-07-03"}, headers=new_user)
    assert r.status_code == 422


def test_duplicate_account_name_conflicts(client, new_user):
    acct(client, new_user, "Bank A", "bank")
    r = client.post("/api/accounts", json={"name": "Bank A", "kind": "bank"}, headers=new_user)
    assert r.status_code == 409


def test_account_with_history_cannot_be_deleted(client, new_user):
    a = acct(client, new_user)
    txn(client, new_user, account_id=a["id"])
    assert client.delete(f"/api/accounts/{a['id']}", headers=new_user).status_code == 409
    b = acct(client, new_user, "Unused")
    assert client.delete(f"/api/accounts/{b['id']}", headers=new_user).status_code == 204


def test_rename_and_change_opening_balance(client, new_user):
    a = acct(client, new_user, opening=100)
    r = client.patch(f"/api/accounts/{a['id']}", json={"name": "MTN MoMo", "opening_balance": 250}, headers=new_user)
    assert r.status_code == 200 and r.json()["name"] == "MTN MoMo" and r.json()["balance"] == 250


def test_assign_and_clear_account_on_a_transaction(client, new_user):
    a = acct(client, new_user, opening=0)
    t = txn(client, new_user, amount=40)
    assert t["accountId"] is None
    assert listing(client, new_user)["unassignedCount"] == 1
    r = client.patch(f"/api/transactions/{t['id']}", json={"account_id": a["id"]}, headers=new_user)
    assert r.json()["accountId"] == a["id"] and bal(client, new_user, a["id"]) == -40
    r = client.patch(f"/api/transactions/{t['id']}", json={"account_id": None}, headers=new_user)
    assert r.json()["accountId"] is None


def test_filter_transactions_by_account(client, new_user):
    a = acct(client, new_user, "A")
    b = acct(client, new_user, "B")
    txn(client, new_user, account_id=a["id"])
    txn(client, new_user, account_id=b["id"])
    rows = client.get(f"/api/transactions?account_id={a['id']}", headers=new_user).json()
    assert len(rows) == 1 and rows[0]["accountId"] == a["id"]


def test_users_cannot_see_or_use_each_others_accounts(client, new_user, u03):
    mine = acct(client, new_user, "Private")
    assert listing(client, u03)["accounts"] == []
    assert client.patch(f"/api/accounts/{mine['id']}", json={"name": "x"}, headers=u03).status_code == 404
    assert client.delete(f"/api/accounts/{mine['id']}", headers=u03).status_code == 404
    r = client.post("/api/transactions", json={"date": "2026-07-02", "amount": 5, "type": "expense",
                                               "account_id": mine["id"]}, headers=u03)
    assert r.status_code == 404
    other = acct(client, u03, "Theirs")
    r = client.post("/api/transfers", json={"from_account_id": mine["id"], "to_account_id": other["id"],
                                            "amount": 5, "date": "2026-07-03"}, headers=u03)
    assert r.status_code == 404


def test_requires_login(client):
    for path in ("/api/accounts", "/api/transfers"):
        assert client.get(path).status_code == 401


def test_forecast_ignores_transfers(client, new_user):
    a = acct(client, new_user, "Bank A", "bank", opening=1000)
    b = acct(client, new_user, "Airtel Money")
    client.post("/api/transfers", json={"from_account_id": a["id"], "to_account_id": b["id"],
                                        "amount": 900, "date": "2026-07-03"}, headers=new_user)
    f = client.get("/api/forecast", headers=new_user).json()
    assert f["items"] == [] and f["totalForecast"] == 0
