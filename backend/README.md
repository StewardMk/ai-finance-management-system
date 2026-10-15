# AI Personal Finance — Backend (FastAPI)

Serves the mobile app. Wraps the logic proven in Notebooks 1–3:
categorise (TF-IDF + Logistic Regression) → anomaly flag (robust z-score) →
forecast (seasonal naive, 3-month fallback) → budget compare → plain-language advice.

## Run it
    pip install -r requirements.txt
    python -m app.seed                      # loads the 6 demo accounts (u01..u06@demo.local / demo1234)
    uvicorn app.main:app --reload --port 8000

Open http://127.0.0.1:8000/docs for the interactive API page (use "Authorize" with a demo login).
The categoriser trains itself on first start (~3 s) if `artifacts/categoriser.joblib` is missing.

## Test it
    python -m pytest -q                     # 75 tests, ~1 minute

## Endpoints (all but register/login/health need a Bearer token)
| Method | Path | What it does |
|---|---|---|
| POST | /api/auth/register | create account (email + password of 8+ characters) |
| POST | /api/auth/login | form login, returns an access token |
| GET | /api/auth/me | who am I |
| GET | /api/transactions/recent?limit= | newest first (Home / History) |
| GET | /api/transactions | filter by type, category, date_from, date_to, flagged; limit/offset |
| POST | /api/transactions | add expense/income; no category means the categoriser chooses; anomaly check runs |
| GET/PATCH/DELETE | /api/transactions/{id} | read / edit (re-categorises) / delete, own rows only |
| GET | /api/forecast?month=YYYY-MM | per-category forecast vs budget (Forecast screen) |
| GET | /api/recommendations?month= | summary banner + per-category advice (Budget Advice screen) |
| GET | /api/spend/monthly-total?months= | monthly totals for the Home mini chart |
| GET | /api/budgets | the user's own budgets |
| PUT/DELETE | /api/budgets/{category} | set / clear a budget (cleared goes back to the suggested budget) |
| GET | /api/health, /api/categories | utility |

## Design notes
- Forecasts and recommendations are computed live from the user's own transactions, so adding one changes the next forecast.
- Budget = the user's own if set, otherwise Notebook 3's suggested budget (6-month average x (1 - trim by elasticity band)).
- Users only ever see their own data; other users' ids return 404. Passwords are bcrypt-hashed; tokens are JWTs (60 min).
- Settings (thresholds, trims, SECRET_KEY, DATABASE_URL, CORS_ORIGINS) live in `app/config.py` / environment.
- Known limits: SQLite (fine for the prototype; set DATABASE_URL for PostgreSQL), no rate limiting, no refresh tokens,
  HTTPS must be provided by the host.

## Database
By default the app uses a local SQLite file. Set `DATABASE_URL` to a Postgres connection string
(for example Supabase's session pooler) and it uses that instead, keeping its tables in the schema
named by `DB_SCHEMA` (default `finance`). Seeding the demo accounts is safe to repeat.
