"""POST /api/messages/parse: drafts only, never saves; suggests accounts; spots duplicates."""
from tests.conftest import login

AIRTEL_IN = "You have received ZMW 169.00 from 977000000 JOHN BANDA.Dial *115# to check your new Bal. TID: PP261125.0948.F20007."
AIRTEL_TILL = "Payment of ZMW 597.00 Till Number IZWEPAY15 IZWE ZAMBIA. Airtel Money bal is ZMW 3.00 TID : MP261029.1530.C32354."
IZWE = "Payment Receipt SALE APPROVED at ICYPEED LIMITED Amount: K597.00 at October 29, 2026 at 3:30 PM GMT 2 https://tinyurl.com/x"
WITHDRAW = "You have withdrawn ZMW 50.00 from 27024 JANE DOE. Bal is ZMW 10.00. TID: CO261125.1015.F90373."
TOPUP = "Y'ello. Your Virtual Card By MoMo ending with 5601 has been topped up with ZMW 30.00 ."
USD = "Y'ello. Transaction of USD 0.60 on your Virtual Card By MoMo ending with 5601 at TikTok has been completed. New Balance: ZMW 12.00"
PIN = "Wrong PIN entered. Forgot your PIN? To RESET it, dial *115#"


def parse(client, h, *msgs):
    r = client.post("/api/messages/parse", json={"messages": list(msgs)}, headers=h)
    assert r.status_code == 200, r.text
    return r.json()["items"]


def account(client, h, name, kind):
    r = client.post("/api/accounts", json={"name": name, "kind": kind}, headers=h)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_requires_login(client):
    assert client.post("/api/messages/parse", json={"messages": ["x"]}).status_code == 401


def test_parses_and_does_not_save(client, new_user):
    before = client.get("/api/transactions", headers=new_user).json()
    (it,) = parse(client, new_user, AIRTEL_IN)
    assert (it["status"], it["suggestedType"], it["amount"], it["date"]) == ("parsed", "income", 169.0, "2026-11-25")
    assert it["merchant"] == "JOHN BANDA" and it["description"] == "ref PP261125.0948.F20007"
    assert client.get("/api/transactions", headers=new_user).json() == before


def test_ignored_and_unrecognised_are_reported(client, new_user):
    a, b = parse(client, new_user, PIN, "Win a free phone")
    assert (a["status"], b["status"]) == ("ignored", "unrecognised") and a["reason"]


def test_izwe_pair_merges_into_one_item(client, new_user):
    items = parse(client, new_user, AIRTEL_TILL, IZWE)
    assert len(items) == 1 and items[0]["merchant"] == "ICYPEED LIMITED"


def test_lines_pasted_together_are_split(client, new_user):
    items = parse(client, new_user, AIRTEL_IN + "\n" + WITHDRAW)
    assert sorted(i["event"] for i in items) == ["cash_withdrawal", "received"]


def test_suggests_the_matching_account(client, new_user):
    airtel = account(client, new_user, "Airtel Money", "mobile_money")
    account(client, new_user, "MTN MoMo", "mobile_money")
    (it,) = parse(client, new_user, AIRTEL_IN)
    assert it["suggestedAccountId"] == airtel


def test_ambiguous_account_is_left_empty(client, new_user):
    account(client, new_user, "Airtel Money 1", "mobile_money")
    account(client, new_user, "Airtel Money 2", "mobile_money")
    (it,) = parse(client, new_user, AIRTEL_IN)
    assert it["suggestedAccountId"] is None


def test_cash_withdrawal_suggests_wallet_to_cash(client, new_user):
    airtel = account(client, new_user, "Airtel Money", "mobile_money")
    cash = account(client, new_user, "Cash", "cash")
    (it,) = parse(client, new_user, WITHDRAW)
    assert (it["suggestedType"], it["suggestedFromAccountId"], it["suggestedToAccountId"]) == ("transfer_out", airtel, cash)


def test_card_topup_goes_from_momo_to_virtual_card(client, new_user):
    momo = account(client, new_user, "MTN MoMo", "mobile_money")
    card = account(client, new_user, "MoMo Virtual Card", "other")
    (it,) = parse(client, new_user, TOPUP)
    assert (it["suggestedFromAccountId"], it["suggestedToAccountId"]) == (momo, card)


def test_usd_purchase_is_flagged_not_converted(client, new_user):
    (it,) = parse(client, new_user, USD)
    assert (it["needsFx"], it["currency"], it["amount"], it["dateAssumed"]) == (True, "USD", 0.6, True)
    assert "USD 0.60" in it["description"]


def test_saved_reference_is_an_exact_duplicate(client, new_user):
    (it,) = parse(client, new_user, AIRTEL_IN)
    body = {"date": it["date"], "amount": it["amount"], "type": "income",
            "merchant": it["merchant"], "description": it["description"]}
    assert client.post("/api/transactions", json=body, headers=new_user).status_code == 201
    (again,) = parse(client, new_user, AIRTEL_IN)
    assert again["duplicate"] == "exact"


def test_same_day_and_amount_is_a_possible_duplicate(client, new_user):
    body = {"date": "2026-11-25", "amount": 169, "type": "income", "description": "typed by hand"}
    assert client.post("/api/transactions", json=body, headers=new_user).status_code == 201
    (it,) = parse(client, new_user, AIRTEL_IN)
    assert it["duplicate"] == "possible"


def test_other_users_data_is_never_used(client, new_user):
    u01 = login(client, "u01@demo.local")
    body = {"date": "2026-11-25", "amount": 169, "type": "income", "description": "ref PP261125.0948.F20007"}
    client.post("/api/transactions", json=body, headers=u01)
    (it,) = parse(client, new_user, AIRTEL_IN)
    assert it["duplicate"] is None


def test_input_limits(client, new_user):
    assert client.post("/api/messages/parse", json={"messages": []}, headers=new_user).status_code == 422
    assert client.post("/api/messages/parse", json={"messages": ["x"] * 21}, headers=new_user).status_code == 422
    assert client.post("/api/messages/parse", json={"messages": ["x" * 2001]}, headers=new_user).status_code == 422
    assert client.post("/api/messages/parse", json={"messages": ["a\x00b"]}, headers=new_user).status_code == 200


def test_one_message_wrapped_over_lines_stays_whole(client, new_user):
    wrapped = "You have received ZMW 169.00 from 977000000 JOHN BANDA.\nDial *115# to check your new Bal.\nTID: PP261125.0948.F20007."
    items = parse(client, new_user, wrapped)
    assert len(items) == 1 and items[0]["status"] == "parsed" and items[0]["amount"] == 169.0
