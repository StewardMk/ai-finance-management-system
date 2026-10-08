from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .database import Base, engine
from .ml import categoriser
from .routers import auth, budgets, insights, transactions


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    categoriser.get_model()          # load (or train once) before the first request
    yield


app = FastAPI(
    title="AI Personal Finance API",
    description="Backend for the AI-Powered Personal Financial Management System: "
                "transactions with auto-categorisation and anomaly flagging, forecasts, "
                "budgets and rule-based recommendations.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS,
                   allow_methods=["*"], allow_headers=["*"])

for r in (auth.router, transactions.router, insights.router, budgets.router):
    app.include_router(r)


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok"}


@app.get("/api/categories", tags=["meta"])
def categories():
    return {"categories": config.CATEGORIES}
