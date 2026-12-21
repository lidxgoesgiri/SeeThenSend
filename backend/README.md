# SeeThenSend backend

FastAPI on Python 3.12 with Postgres. One folder per feature: `handler` (HTTP), `model` (shapes), `service` (logic and
SQL), and the tests next to them.

## Run it

Needs [uv](https://docs.astral.sh/uv/) and Docker.

```sh
docker run --name sts-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:5433:5432 -d postgres:18
docker exec sts-pg createdb -U postgres sts
docker exec sts-pg createdb -U postgres sts_test
uv sync
uv run python cmd/migrate.py
uv run uvicorn app.main:app --reload --port 8000
```

Without a `.env` file the app uses local defaults and a mock try-on engine that draws "MOCK" on the picture. To change
a setting, copy `.env.example` to `.env` and start with `uv run --env-file .env uvicorn app.main:app`.

## Check it

```sh
uv run python cmd/verify.py
```

runs formatting, lint, the security linter, the contract linter (`npm ci` in `../api` first) and every test. The tests use
a real Postgres (`TEST_DATABASE_URL`, default `sts_test` above), no network and no real time.
