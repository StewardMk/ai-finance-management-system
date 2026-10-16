import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app import ratelimit, seed as seed_module
from app.database import Base, get_db, make_engine
from app.main import app
from app.ml import categoriser


@pytest.fixture(scope="session", autouse=True)
def trained_model():
    categoriser.get_model()          # train once for the whole test run if needed


def _make_client(raise_exceptions: bool):
    """Fresh in-memory database per test, with demo users U01 and U03 loaded."""
    engine = make_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    with Session() as db:
        seed_module.seed(db, only_users=["U01", "U03"])

    def override():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    ratelimit.reset()
    app.dependency_overrides[get_db] = override
    with TestClient(app, raise_server_exceptions=raise_exceptions) as c:
        c.session_factory = Session
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def client():
    yield from _make_client(True)


@pytest.fixture()
def safe_client():
    """Same, but server crashes come back as HTTP 500 responses instead of raising,
    so security tests can assert 'never a 500'."""
    yield from _make_client(False)


def login(client, email, password="demo1234"):
    r = client.post("/api/auth/login", data={"username": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def u03(client):
    return login(client, "u03@demo.local")


@pytest.fixture()
def u01(client):
    return login(client, "u01@demo.local")


@pytest.fixture()
def new_user(client):
    r = client.post("/api/auth/register", json={"email": "new@example.com", "password": "s3cretpass"})
    assert r.status_code == 201
    return login(client, "new@example.com", "s3cretpass")
