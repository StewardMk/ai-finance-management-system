import pytest

from .conftest import login


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_register_login_me(client):
    r = client.post("/api/auth/register",
                    json={"email": "Ana@Example.com", "password": "longenough1", "full_name": "Ana"})
    assert r.status_code == 201
    assert r.json()["email"] == "ana@example.com"          # normalised
    assert "password" not in r.text
    headers = login(client, "ana@example.com", "longenough1")
    assert client.get("/api/auth/me", headers=headers).json()["full_name"] == "Ana"


def test_duplicate_email_rejected_case_insensitively(client):
    body = {"email": "dup@example.com", "password": "longenough1"}
    assert client.post("/api/auth/register", json=body).status_code == 201
    assert client.post("/api/auth/register",
                       json={**body, "email": "DUP@example.com"}).status_code == 409


@pytest.mark.parametrize("body", [
    {"email": "a@example.com", "password": "short"},
    {"email": "not-an-email", "password": "longenough1"},
    {"email": "a@example.com"},
])
def test_register_validation(client, body):
    assert client.post("/api/auth/register", json=body).status_code == 422


def test_wrong_password_and_unknown_user_look_identical(client):
    a = client.post("/api/auth/login", data={"username": "u03@demo.local", "password": "nope"})
    b = client.post("/api/auth/login", data={"username": "ghost@demo.local", "password": "nope"})
    assert a.status_code == b.status_code == 401
    assert a.json() == b.json()


def test_password_is_hashed_in_database(client):
    from app.models import User
    from app.main import app
    from app.database import get_db
    db = next(app.dependency_overrides[get_db]())
    u = db.query(User).filter_by(email="u03@demo.local").one()
    assert u.password_hash != "demo1234" and u.password_hash.startswith("$2")


PROTECTED = [
    ("get", "/api/auth/me"), ("get", "/api/transactions/recent"), ("get", "/api/transactions"),
    ("post", "/api/transactions"), ("get", "/api/transactions/1"), ("patch", "/api/transactions/1"),
    ("delete", "/api/transactions/1"), ("get", "/api/forecast"), ("get", "/api/recommendations"),
    ("get", "/api/spend/monthly-total"), ("get", "/api/budgets"), ("put", "/api/budgets/Groceries"),
    ("delete", "/api/budgets/Groceries"),
]


@pytest.mark.parametrize("method,path", PROTECTED)
def test_every_data_endpoint_requires_a_token(client, method, path):
    assert getattr(client, method)(path).status_code == 401


def test_garbage_and_tampered_tokens_rejected(client, u03):
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
    good = u03["Authorization"].split()[1]
    tampered = good[:-3] + ("AAA" if not good.endswith("AAA") else "BBB")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tampered}"}).status_code == 401


def test_expired_token_rejected(client, monkeypatch):
    from app import config
    monkeypatch.setattr(config, "ACCESS_TOKEN_MINUTES", -1)
    r = client.post("/api/auth/login", data={"username": "u03@demo.local", "password": "demo1234"})
    token = r.json()["access_token"]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401
