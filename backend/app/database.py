from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from . import config


class Base(DeclarativeBase):
    pass


def make_engine(url: str = config.DATABASE_URL):
    kwargs = {}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
        if ":memory:" in url:
            from sqlalchemy.pool import StaticPool
            kwargs["poolclass"] = StaticPool
    else:
        kwargs["pool_pre_ping"] = True   # recover from connections the host dropped
        kwargs["pool_recycle"] = 300
    engine = create_engine(url, **kwargs)
    if not url.startswith("sqlite") and config.DB_SCHEMA:
        # Send every table to the app's own schema (no schema names in the models).
        engine = engine.execution_options(schema_translate_map={None: config.DB_SCHEMA})
    return engine


engine = make_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
