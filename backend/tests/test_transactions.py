import datetime as dt

import pytest


def post(client, headers, **kw):
    body = {"date": "2026-07-02", "amount": 100, "type": "expense", **kw}
    return client.post("/api/transactions", json=body, headers=headers)


# ---- categorise on add ----
def test_categoriser_runs_when_no_category_given(client, new_user):
    r = post(client, new_user, merchant="Shoprite", description="Shoprite Manda Hill", amount=450)
    assert r.status_code == 201
    j = r.json()
    assert j["category"] == "Groceries"
    assert j["categorySource"] == "predicted"
    assert 0.6 <= j["categoryConfidence"] <= 1.0


def test_unrecognisable_text_goes_to_needs_review(client, new_user):
    # NB: the categoriser (Notebook 1) also uses log(amount) as a feature, so for
    # unfamiliar text a very large or very small amount can still tip it over the
    # 0.60 confidence line. These two cases are ones where the amount does not.
    for text, amt in (("xkcd plmq", 20), ("asdfgh", 300)):
        j = post(client, new_user, description=text, amount=amt).json()
        assert j["category"] == "Needs review", text
        assert j["categorySource"] == "needs_review"
        assert j["flagged"] is False


def test_empty_description_goes_to_needs_review(client, new_user):
    assert post(client, new_user, amount=50).json()["category"] == "Needs review"


def test_user_chosen_category_beats_the_model(client, new_user):
    j = post(client, new_user, description="Shoprite", category="Health", amount=80).json()
    assert j["category"] == "Health" and j["categorySource"] == "user"
    assert j["categoryConfidence"] is None


def test_income_has_no_category(client, new_user):
    j = post(client, new_user, type="income", description="Salary", amount=9000).json()
    assert j["type"] == "income" and j["category"] is None and j["flagged"] is False


# ---- validation ----
@pytest.mark.parametrize("kw", [
    {"amount": 0}, {"amount": -5}, {"category": "Gambling"}, {"date": "not-a-date"}, {"type": "transfer"},
])
def test_invalid_input_rejected(client, new_user, kw):
    assert post(client, new_user, **kw).status_code == 422


# ---- anomaly flagging ----
def test_large_amount_is_flagged_against_own_history(client, u03):
    big = post(client, u03, description="Shoprite", category="Groceries", amount=250000).json()
    assert big["flagged"] is True


def test_normal_amount_is_not_flagged(client, u03):
    ok = post(client, u03, description="Shoprite", category="Groceries", amount=200).json()
    assert ok["flagged"] is False


def test_no_flag_without_enough_history(client, new_user):
    for _ in range(3):
        post(client, new_user, category="Groceries", amount=100)
    assert post(client, new_user, category="Groceries", amount=100000).json()["flagged"] is False


def test_flag_appears_once_history_exists(client, new_user):
    for amt in (100, 110, 95, 105, 98, 102):
        post(client, new_user, category="Groceries", amount=amt)
    assert post(client, new_user, category="Groceries", amount=5000).json()["flagged"] is True


# ---- read / list ----
def test_recent_is_newest_first_and_limited(client, u03):
    rows = client.get("/api/transactions/recent?limit=5", headers=u03).json()
    assert len(rows) == 5
    dates = [r["date"] for r in rows]
    assert dates == sorted(dates, reverse=True)
    assert dates[0] == "2026-06-30"


def test_recent_limit_bounds(client, u03):
    assert client.get("/api/transactions/recent?limit=0", headers=u03).status_code == 422
    assert client.get("/api/transactions/recent?limit=101", headers=u03).status_code == 422


def test_list_filters(client, u03):
    r = client.get("/api/transactions?category=Rent%20%26%20Housing&date_from=2026-06-01&date_to=2026-06-30",
                   headers=u03).json()
    assert r and all(t["category"] == "Rent & Housing" and t["date"].startswith("2026-06") for t in r)
    inc = client.get("/api/transactions?type=income&limit=500", headers=u03).json()
    assert inc and all(t["type"] == "income" for t in inc)
    fl = client.get("/api/transactions?flagged=true&limit=500", headers=u03).json()
    assert fl and all(t["flagged"] for t in fl)


def test_list_paging(client, u03):
    a = client.get("/api/transactions?limit=3&offset=0", headers=u03).json()
    b = client.get("/api/transactions?limit=3&offset=3", headers=u03).json()
    assert {t["id"] for t in a}.isdisjoint({t["id"] for t in b})


# ---- edit / delete ----
def test_patch_amount_keeps_manual_category(client, new_user):
    t = post(client, new_user, category="Transport", amount=100).json()
    j = client.patch(f"/api/transactions/{t['id']}", json={"amount": 120}, headers=new_user).json()
    assert j["amount"] == 120 and j["category"] == "Transport" and j["categorySource"] == "user"


def test_patch_category_manually(client, new_user):
    t = post(client, new_user, description="xkcd plmq", amount=20).json()
    assert t["category"] == "Needs review"
    j = client.patch(f"/api/transactions/{t['id']}", json={"category": "Health"}, headers=new_user).json()
    assert j["category"] == "Health" and j["categorySource"] == "user"


def test_patch_description_recategorises_predicted_rows(client, new_user):
    t = post(client, new_user, description="xkcd plmq", amount=20).json()
    j = client.patch(f"/api/transactions/{t['id']}", json={"description": "Shoprite Manda Hill"},
                     headers=new_user).json()
    assert j["category"] == "Groceries" and j["categorySource"] == "predicted"


def test_delete_then_gone(client, new_user):
    t = post(client, new_user, category="Health", amount=10).json()
    assert client.delete(f"/api/transactions/{t['id']}", headers=new_user).status_code == 204
    assert client.get(f"/api/transactions/{t['id']}", headers=new_user).status_code == 404
    assert client.delete(f"/api/transactions/{t['id']}", headers=new_user).status_code == 404


def test_patch_rejects_bad_values(client, new_user):
    t = post(client, new_user, category="Health", amount=10).json()
    assert client.patch(f"/api/transactions/{t['id']}", json={"amount": -1}, headers=new_user).status_code == 422


# ---- isolation between users ----
def test_users_cannot_touch_each_others_transactions(client, u01, u03):
    mine = client.get("/api/transactions/recent?limit=1", headers=u03).json()[0]
    tid = mine["id"]
    assert client.get(f"/api/transactions/{tid}", headers=u01).status_code == 404
    assert client.patch(f"/api/transactions/{tid}", json={"amount": 1}, headers=u01).status_code == 404
    assert client.delete(f"/api/transactions/{tid}", headers=u01).status_code == 404
    assert client.get(f"/api/transactions/{tid}", headers=u03).json()["amount"] == mine["amount"]


def test_lists_only_contain_own_rows(client, u01, u03):
    a = {t["id"] for t in client.get("/api/transactions?limit=500", headers=u01).json()}
    b = {t["id"] for t in client.get("/api/transactions?limit=500", headers=u03).json()}
    assert a and b and a.isdisjoint(b)


def test_nonexistent_transaction_404(client, u03):
    assert client.get("/api/transactions/99999999", headers=u03).status_code == 404
