from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .database import Base, engine
from .ml import categoriser
from .routers import accounts, auth, budgets, insights, messages, transactions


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

@app.exception_handler(RequestValidationError)
async def validation_errors(request: Request, exc: RequestValidationError):
    """Say which field is wrong and why, but never echo the submitted value back
    (it may be a password, and values like NaN cannot be written as JSON)."""
    errors = [{"loc": [str(x) for x in e["loc"]], "msg": e["msg"], "type": e["type"]}
              for e in exc.errors()]
    return JSONResponse({"detail": errors}, status_code=422)


@app.middleware("http")
async def safety_net(request: Request, call_next):
    if "%00" in str(request.url):                      # NUL bytes crash Postgres queries
        return JSONResponse({"detail": "Invalid character in request"}, status_code=400)
    try:
        response = await call_next(request)
    except Exception:                                  # never show stack traces to clients
        import logging
        logging.getLogger("app").exception("Unhandled error on %s %s", request.method, request.url.path)
        response = JSONResponse({"detail": "Internal server error"}, status_code=500)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


for r in (auth.router, transactions.router, insights.router, budgets.router, accounts.router, messages.router):
    app.include_router(r)


@app.get("/api/health", tags=["meta"])
def health():
    return {"status": "ok"}


@app.get("/api/categories", tags=["meta"])
def categories():
    return {"categories": config.CATEGORIES}
