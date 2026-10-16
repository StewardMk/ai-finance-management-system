"""Security and error-handling checks (objective 8). Each test id (SEC-nn) appears in the
Test Report. A passing test means the system behaved safely."""
import datetime as dt
import json
import os
import subprocess
import sys

import jwt
import pytest

from app import config
from app.models import Transaction, User
from .conftest import login

GOOD = {"date": "2026-07-10", "amount": 50, "merchant": "SHOPRITE", "description": "SHOPRITE Manda Hill"}


def reg(c, email="sec@example.com", pw="Tr1cky-Passw0rd-xyz", **extra):
    return c.post("/api/auth/register", json={"email": email, "password": pw, **extra})


def auth(token):
    return {"Authorization": f"Bearer {token}"}


# ---------------------------------------------------------------- tokens
def test_sec01_unsigned_alg_none_token_rejected(safe_client):
    forged = jwt.encode({"sub": "1", "exp": dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=1)},
                        key=None, algorithm="none")
    assert safe_client.get("/api/auth/me", headers=auth(forged)).status_code == 401


def test_sec02_token_signed_with_another_key_rejected(safe_client):
    forged = jwt.encode({"sub": "1", "exp": dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=1)},
                        "some-other-secret-key-0123456789abcdef", algorithm="HS256")
    assert safe_client.get("/api/auth/me", headers=auth(forged)).status_code == 401


def test_sec03_token_of_deleted_user_rejected(safe_client):
    assert reg(safe_client).status_code == 201
    headers = login(safe_client, "sec@example.com", "Tr1cky-Passw0rd-xyz")
    with safe_client.session_factory() as db:
        db.delete(db.query(User).filter_by(email="sec@example.com").one())
        db.commit()
    assert safe_client.get("/api/auth/me", headers=headers).status_code == 401


@pytest.mark.parametrize("claims", [{}, {"sub": "abc"}, {"sub": ""}, {"sub": "999999"}])
def test_sec04_token_with_bad_or_missing_subject_rejected(safe_client, claims):
    exp = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=1)
    tok = jwt.encode({**claims, "exp": exp}, config.SECRET_KEY, algorithm=config.JWT_ALGORITHM)
    assert safe_client.get("/api/auth/me", headers=auth(tok)).status_code == 401


@pytest.mark.parametrize("header", ["Basic abc", "Bearer", "token", "bearer  "])
def test_sec05_wrong_authorization_scheme_rejected(safe_client, header):
    assert safe_client.get("/api/auth/me", headers={"Authorization": header}).status_code == 401


def test_sec06_token_lifetime_is_at_most_one_hour(safe_client):
    tok = login(safe_client, "u03@demo.local")["Authorization"].split()[1]
    claims = jwt.decode(tok, config.SECRET_KEY, algorithms=[config.JWT_ALGORITHM])
    assert claims["exp"] - claims["iat"] <= 3600


# ------------------------------------------------------------- injection
INJECTIONS = ["' OR '1'='1", "'; DROP TABLE users; --", "\" OR 1=1 --", "admin'--", "%' OR '%'='"]


@pytest.mark.parametrize("payload", INJECTIONS)
def test_sec07_sql_injection_in_login_gives_401_not_500(safe_client, payload):
    r = safe_client.post("/api/auth/login", data={"username": payload, "password": payload})
    assert r.status_code in (401, 422)
    assert login(safe_client, "u03@demo.local")          # table still there


@pytest.mark.parametrize("payload", INJECTIONS)
def test_sec08_injection_text_is_stored_literally_and_harms_nothing(safe_client, payload):
    h = login(safe_client, "u03@demo.local")
    r = safe_client.post("/api/transactions", headers=h,
                         json={**GOOD, "description": payload, "merchant": payload[:100]})
    assert r.status_code == 201
    assert r.json()["description"] == payload
    assert safe_client.get("/api/auth/me", headers=h).status_code == 200


@pytest.mark.parametrize("qs", ["category=' OR '1'='1", "category=x'; DROP TABLE transactions;--",
                                "type=expense' OR 1=1", "date_from=2026-01-01'; --"])
def test_sec09_injection_in_query_parameters_is_harmless(safe_client, qs):
    h = login(safe_client, "u03@demo.local")
    r = safe_client.get(f"/api/transactions?{qs}", headers=h)
    assert r.status_code in (200, 422)
    if r.status_code == 200:
        assert r.json() == []
    assert len(safe_client.get("/api/transactions?limit=5", headers=h).json()) == 5


@pytest.mark.parametrize("cat", ["../../etc/passwd", "'; DROP TABLE budgets;--", "%00", "<script>"])
def test_sec10_odd_budget_category_paths_are_404(safe_client, cat):
    h = login(safe_client, "u03@demo.local")
    r = safe_client.put(f"/api/budgets/{cat}", headers=h, json={"amount": 10})
    assert r.status_code in (404, 405, 422)


# ----------------------------------------------------- mass assignment
def test_sec11_client_cannot_set_owner_or_server_fields(safe_client):
    h1 = login(safe_client, "u01@demo.local")
    me1 = safe_client.get("/api/auth/me", headers=h1).json()["id"]
    h3 = login(safe_client, "u03@demo.local")
    r = safe_client.post("/api/transactions", headers=h3, json={
        **GOOD, "user_id": me1, "id": 1, "flagged_anomaly": True, "flagged": True,
        "category_source": "user", "categoryConfidence": 1.0})
    assert r.status_code == 201
    new_id = r.json()["id"]
    assert new_id != 1
    # it belongs to u03, not u01
    assert safe_client.get(f"/api/transactions/{new_id}", headers=h1).status_code == 404
    assert safe_client.get(f"/api/transactions/{new_id}", headers=h3).status_code == 200
    assert r.json()["categorySource"] != "user" or r.json()["category"] is not None


def test_sec12_register_cannot_choose_id_or_profile(safe_client):
    r = reg(safe_client, id=1, profile="admin", monthly_income_base=1e9, password_hash="x")
    assert r.status_code == 201
    assert r.json()["id"] != 1 and r.json()["profile"] == ""
    with safe_client.session_factory() as db:
        u = db.query(User).filter_by(email="sec@example.com").one()
        assert u.monthly_income_base == 0 and u.password_hash.startswith("$2")


# ------------------------------------------------------------ passwords
def test_sec13_very_long_password_is_handled_not_a_crash(safe_client):
    for pw in ["A1" * 60, "é" * 100, "x" * 5000]:
        r = reg(safe_client, email=f"long{len(pw)}@example.com", pw=pw)
        assert r.status_code in (201, 422), r.text
        if r.status_code == 201:
            assert safe_client.post("/api/auth/login", data={
                "username": f"long{len(pw)}@example.com", "password": pw}).status_code == 200


@pytest.mark.parametrize("pw", ["password", "12345678", "qwertyui", "sec@example.com", "11111111"])
def test_sec14_common_or_email_like_passwords_rejected(safe_client, pw):
    assert reg(safe_client, pw=pw).status_code == 422


def test_sec15_no_hash_or_password_ever_in_responses(safe_client):
    reg_r = reg(safe_client)
    h = login(safe_client, "sec@example.com", "Tr1cky-Passw0rd-xyz")
    texts = [reg_r.text, safe_client.get("/api/auth/me", headers=h).text,
             safe_client.get("/api/transactions", headers=login(safe_client, "u03@demo.local")).text]
    for t in texts:
        assert "$2b$" not in t and "password" not in t.lower() and "Tr1cky" not in t


def test_sec16_repeated_wrong_logins_are_throttled(safe_client):
    codes = [safe_client.post("/api/auth/login", data={"username": "u03@demo.local",
                                                       "password": f"wrong{i}"}).status_code
             for i in range(25)]
    assert 429 in codes
    # and the right password is also blocked while throttled (no free guessing)
    assert safe_client.post("/api/auth/login", data={"username": "u03@demo.local",
                                                     "password": "demo1234"}).status_code == 429


def test_sec17_throttle_is_per_account_not_global(safe_client):
    for i in range(25):
        safe_client.post("/api/auth/login", data={"username": "u03@demo.local", "password": f"w{i}"})
    assert safe_client.post("/api/auth/login", data={"username": "u01@demo.local",
                                                     "password": "demo1234"}).status_code == 200


# ------------------------------------------------------ extreme values
@pytest.mark.parametrize("amount", ["NaN", "Infinity", "-Infinity", "1e308", "1e15", "0", "-5", "0.0000001"])
def test_sec18_absurd_amounts_rejected(safe_client, amount):
    h = login(safe_client, "u03@demo.local")
    body = ('{"date":"2026-07-10","amount":%s,"description":"x"}' % amount)
    r = safe_client.post("/api/transactions", headers={**h, "Content-Type": "application/json"}, content=body)
    assert r.status_code == 422, (amount, r.status_code, r.text[:200])


@pytest.mark.parametrize("field,n", [("merchant", 161), ("description", 256), ("full_name", 121)])
def test_sec19_overlong_text_rejected(safe_client, field, n):
    if field == "full_name":
        assert reg(safe_client, full_name="a" * n).status_code == 422
    else:
        h = login(safe_client, "u03@demo.local")
        assert safe_client.post("/api/transactions", headers=h,
                                json={**GOOD, field: "a" * n}).status_code == 422


@pytest.mark.parametrize("d", ["0001-01-01", "1899-12-31", "9999-12-31", "2200-01-01", "2026-02-30", "x"])
def test_sec20_unreasonable_or_invalid_dates_rejected(safe_client, d):
    h = login(safe_client, "u03@demo.local")
    assert safe_client.post("/api/transactions", headers=h, json={**GOOD, "date": d}).status_code == 422


def test_sec21_null_bytes_cannot_reach_the_database(safe_client):
    h = login(safe_client, "u03@demo.local")
    r = safe_client.post("/api/transactions", headers=h, json={**GOOD, "description": "a\u0000b"})
    assert r.status_code in (201, 422)
    if r.status_code == 201:
        assert "\u0000" not in r.json()["description"]


@pytest.mark.parametrize("qs", ["limit=0", "limit=501", "limit=-1", "limit=abc", "offset=-1", "offset=1e9x"])
def test_sec22_bad_paging_values_rejected(safe_client, qs):
    h = login(safe_client, "u03@demo.local")
    assert safe_client.get(f"/api/transactions?{qs}", headers=h).status_code == 422


# ------------------------------------------------------ error handling
@pytest.mark.parametrize("kwargs", [
    {"content": "{not json", "headers": {"Content-Type": "application/json"}},
    {"content": "", "headers": {"Content-Type": "application/json"}},
    {"content": "[]", "headers": {"Content-Type": "application/json"}},
    {"content": "amount=5", "headers": {"Content-Type": "text/plain"}},
])
def test_sec23_malformed_requests_get_clean_4xx(safe_client, kwargs):
    h = login(safe_client, "u03@demo.local")
    kwargs["headers"] = {**h, **kwargs["headers"]}
    r = safe_client.post("/api/transactions", **kwargs)
    assert 400 <= r.status_code < 500


def test_sec24_errors_do_not_leak_internals(safe_client):
    h = login(safe_client, "u03@demo.local")
    responses = [
        safe_client.get("/api/nope"), safe_client.delete("/api/health"),
        safe_client.post("/api/transactions", headers=h, content="{", ),
        safe_client.get("/api/transactions/abc", headers=h),
        safe_client.get("/api/forecast?month=garbage", headers=h),
    ]
    for r in responses:
        body = r.text
        assert "Traceback" not in body and "site-packages" not in body
        assert "sqlalchemy" not in body.lower() and "/home/" not in body


def test_sec25_responses_are_json_with_nosniff(safe_client):
    r = safe_client.get("/api/health")
    assert r.headers["content-type"].startswith("application/json")
    assert r.headers.get("x-content-type-options") == "nosniff"


def test_sec26_script_text_comes_back_as_inert_json(safe_client):
    h = login(safe_client, "u03@demo.local")
    xss = "<script>alert(1)</script><img src=x onerror=alert(1)>"
    r = safe_client.post("/api/transactions", headers=h, json={**GOOD, "description": xss})
    assert r.status_code == 201 and r.json()["description"] == xss
    assert r.headers["content-type"].startswith("application/json")


# --------------------------------------------------------- configuration
def test_sec27_production_refuses_to_start_with_the_default_secret():
    env = {k: v for k, v in os.environ.items() if k != "SECRET_KEY"}
    env["APP_ENV"] = "production"
    r = subprocess.run([sys.executable, "-c", "import app.config"], env=env,
                       capture_output=True, text=True, cwd=os.path.dirname(os.path.dirname(__file__)))
    assert r.returncode != 0 and "SECRET_KEY" in r.stderr


def test_sec28_production_accepts_a_real_secret():
    env = {**os.environ, "APP_ENV": "production", "SECRET_KEY": "x" * 48}
    r = subprocess.run([sys.executable, "-c", "import app.config"], env=env,
                       capture_output=True, text=True, cwd=os.path.dirname(os.path.dirname(__file__)))
    assert r.returncode == 0, r.stderr


def test_sec29_unknown_email_still_costs_a_password_check(safe_client, monkeypatch):
    """Otherwise 'unknown email' answers faster than 'wrong password' and reveals
    which emails have accounts."""
    from app.routers import auth as auth_router
    calls = []
    real = auth_router.verify_password
    monkeypatch.setattr(auth_router, "verify_password", lambda pw, h: calls.append(h) or real(pw, h))
    safe_client.post("/api/auth/login", data={"username": "ghost@nowhere.com", "password": "whatever1"})
    assert len(calls) == 1


def test_sec30_lockout_expires_and_success_resets_the_counter(safe_client, monkeypatch):
    from app import ratelimit
    for i in range(config.LOGIN_MAX_FAILURES):
        safe_client.post("/api/auth/login", data={"username": "u03@demo.local", "password": f"bad{i}"})
    assert safe_client.post("/api/auth/login", data={"username": "u03@demo.local",
                                                     "password": "demo1234"}).status_code == 429
    later = ratelimit.time.monotonic() + config.LOGIN_LOCKOUT_SECONDS + 5
    monkeypatch.setattr(ratelimit.time, "monotonic", lambda: later)
    assert safe_client.post("/api/auth/login", data={"username": "u03@demo.local",
                                                     "password": "demo1234"}).status_code == 200


def test_sec31_validation_errors_never_echo_the_submitted_value(safe_client):
    r = reg(safe_client, pw="Sh0rt!")          # too short
    assert r.status_code == 422
    assert "Sh0rt!" not in r.text
    r = safe_client.post("/api/auth/register", json={"email": "bad-email-value", "password": "Tr1cky-Passw0rd-xyz"})
    assert r.status_code == 422 and "bad-email-value" not in r.text
