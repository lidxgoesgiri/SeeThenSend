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
a real Postgres (`TEST_DATABASE_URL`, default `sts_test` above), no network and no real time. They run in four processes,
and each makes its own database next to that one (`sts_test_gw0` and so on).

## What happens to a photo

1. **It is checked and cleaned.** The shopper confirms that she is an adult and that it is her own photo. The type is read
   from the bytes, not from the file name. Only an upright JPEG of at most 1600 px without metadata is stored, so no
   location is kept.
2. **The try-on moves one step at a time.** There is no worker process. Every time the shopper's page asks how far it is,
   the server does the next step: send both pictures, start, ask, download, check the colour. A lease of 60 seconds keeps
   two requests from doing the same step, and no database connection waits while Clothsy works. A start that got no
   answer is repeated with the same idempotency key, so it cannot cost a second credit.
3. **The colour is checked.** The garment in the result is compared with the product picture (CIEDE2000). When the colour
   came out different, the shopper sees the garment on the model instead, because the picture on her would promise a
   colour she will not get.
4. **The result is stored byte for byte**, with the metadata that marks it as made by AI. Above 4 MB it becomes a smaller
   JPEG with the same mark.
5. **Everything is deleted** 24 hours after she answers, 7 days after the upload at the latest, or at once when she asks.
   Private pictures open only through a signed link that works for 10 minutes.

The time of a try-on is counted from the moment the photo is stored to the moment the checked result is stored. It
includes the pause between two questions to Clothsy, so the real time is a little shorter, never longer.
