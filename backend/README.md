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

With `--release` it also fails while a picture of the catalogue is a placeholder, or while there are too few recorded
try-ons to say how long one takes.

## Deploy it

The service is a Vercel project of its own with this folder as its root, next to a Neon Postgres in the same region. It
runs at `https://seethensend-api.vercel.app` and answers only the frontend. Its
[health](https://seethensend-api.vercel.app/api/v1/health) is open to everyone.

1. Set the variables of [.env.example](.env.example) in that project. A hosted app does not start while one of them is
   missing or too short, and its log names the variable. It refuses `CLOTHSY_MODE=mock`; `off` works without a key.
2. Create the tables through the direct connection: `DATABASE_URL_UNPOOLED=... uv run python cmd/migrate.py`. The app
   itself works through a pooler in transaction mode as well.
3. `vercel deploy --dry` lists what would be uploaded, and `vercel deploy --prod` uploads it. Only what
   [.vercelignore](.vercelignore) names leaves this computer, so `.env` never does.
4. Walk through it, with `PROXY_SECRET` and `CRON_SECRET` as the service has them:

   ```sh
   uv run --env-file .env.production python cmd/smoke.py https://your-project.vercel.app
   ```

   It acts as a store and as a shopper and stops at the first thing that is wrong, for example a setting, a missing
   picture, or an API that anyone may call. With `--live` it also makes one real try-on, which costs a credit.

## What happens to a photo

1. **It is checked and cleaned.** The shopper confirms that she is an adult and that it is her own photo. The type is read
   from the bytes, not from the file name. Only an upright JPEG of at most 1600 px without metadata is stored, so no
   location is kept.
2. **The try-on moves one step at a time.** There is no worker process. Every time the shopper's page asks how far it is,
   the server does the next step: send both pictures, start, ask, download, check the result. A lease of 60 seconds keeps
   two requests from doing the same step, and no database connection waits while Clothsy works. A start that got no
   answer is repeated with the same idempotency key, so it cannot cost a second credit.
3. **The result is checked** against the product picture: the colour of the garment (CIEDE2000) and the length of its
   sleeves. When the colour came out different, or the sleeves clearly too short, the shopper sees the garment on the
   model instead, because the picture on her would promise something she will not get.
4. **The result is stored byte for byte**, with the metadata that marks it as made by AI. Above 4 MB it becomes a smaller
   JPEG with the same mark.
5. **Everything is deleted** 24 hours after she answers (or after the upload, if that comes later), 7 days after the
   upload at the latest, or at once when she asks. Private pictures open only through a signed link that works for 10
   minutes.

## What happens although nobody asks

Vercel calls `GET /api/v1/internal/sweep` every 15 minutes ([vercel.json](vercel.json)) and identifies itself with
`CRON_SECRET`. One run

- deletes pictures whose time is over, stores that nobody used for 14 days, and upload ids that Clothsy has forgotten,
- applies the store's waiting rule to orders that got no answer,
- asks how many credits are left, and
- moves up to five try-ons on whose shoppers have closed the page.

Every step can be repeated, and one that fails does not stop the others. A late sweep shows nobody an expired picture:
its link stops working on time anyway. To run it by hand:

```sh
curl -H "Authorization: Bearer dev-cron-secret" http://127.0.0.1:8000/api/v1/internal/sweep
```

## The recorded try-ons

The catalogue shows every colour on a model, and two products on an example shopper as well. These pictures are real
try-ons that are made beforehand, with the same client and the same checks as those of shoppers. One that is not made
yet, or did not pass, is left out of the catalogue, and the product picture stands there alone.

```sh
uv run --env-file .env python cmd/render_catalog.py                                 # what is missing, costs nothing
uv run --env-file .env python cmd/render_catalog.py --yes --max-credits 3 --only 3  # makes the first three
```

It needs `CLOTHSY_API_KEY`, and every start costs a credit. `renders.json` names a try-on before it is started, so a run
that was stopped goes on with the same one instead of buying another. One that failed or looks wrong is made again only
with `--retry`.

## Where the numbers come from

`GET /api/v1/evidence/tryons` puts the recorded try-ons of the catalogue and the live ones of shoppers together. Failures
are counted, and so are recorded try-ons that were replaced by newer ones. The mock engine is not.

- **Time** runs from the request to the moment the checked result is stored. It includes the last pause between two
  questions to Clothsy and the wait for the second answer, so the real time can be shorter by that much, never longer.
  When the two took more than 7.5 seconds (a pause of 2.5 and the longest answer that we wait for, 5) and more than 10% of
  the whole time, the try-on is counted as `excluded` instead. The limit was 5 seconds until the first recorded try-ons
  showed that the answer that brings the picture takes 2.5 to 3.1 seconds by itself.
- **Colour** is the difference between the product picture and the garment in the result (CIEDE2000). Up to 8.0 counts as
  the same colour.
- **Sleeves** are too short when both arms are bare where the product picture has sleeve, for at least a quarter of the
  garment's length. `shortened` counts these among the ones that kept their colour. Nothing is said when an arm is bent
  or lifted, when the wall has the colour of skin, or when the photo ends at the hips. The limits in
  [sleeves.py](app/tryon/sleeves.py) come from the twelve recorded try-ons, each changed in 20 ways (mirrored, darker,
  cropped, tilted and so on), and from drawn people. Hem, fit and pattern are not measured.
- Below five samples there is no percentile and no median.

[`evidence/live-loop.json`](../evidence/live-loop.json) is one live try-on through the hosted site on 22 December 2026, from
the example shopper's photo to the [picture that came back](../evidence/live-loop.jpg) (AI-generated try-on). Its colour
passed the check. It took 52 seconds, the longest of the twelve counted by then; their median was 22.

`GET /api/v1/experiment/results` holds the results of a small study with pretend orders. What it measures, and when it
stops, was written down before the first answer: [protocol](../docs/experiment-protocol.md).
