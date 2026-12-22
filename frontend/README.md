# SeeThenSend frontend

Next.js (App Router), React and Tailwind CSS. The pages hold no order rules of their own: what they show comes from the
backend's answers, and the types of those answers are generated from the contract in [`../api`](../api/openapi.yaml).

## Run it

Needs Node 22.18 or newer, and the [backend](../backend/README.md) on port 8000.

```sh
npm ci
npm run dev
```

To see the states without a backend, put `NEXT_PUBLIC_API_MODE=fixtures` in `.env.local`. The pages then show drawn
sample data, marked "Sample data", and `/specimen` shows every colour, text size and piece on one page. A production
build refuses this mode.

## Check it

```sh
npm run verify
```

runs the type check, the linter, the unit tests, the build and the browser tests. The browser tests need Chrome and
what the backend's own tests need: uv, and Postgres with the database `sts_test`. They start the real backend with a
mock try-on engine and a database next to that one, build the site, and use it the way a store and a shopper would.
`REUSE=1 npm run e2e` leaves servers that are already running alone.

After a change to the contract, `npm run types` writes the types again. The type check then fails wherever a new error,
event or status still has no text.

## How it is put together

| Folder | What it holds |
|---|---|
| `app/` | One folder per page |
| `components/` | `ui/` has the controls, `proof/` the pieces of the order's story, `motion/` the switch for movement |
| `lib/` | The API client, the texts for every status and error, photo preparation, dates and prices |
| `styles/` | `tokens.css` is the only place with colour values |
| `public/` | `hero/` has the pictures of the home page. `scripts/home-pictures.mjs` cuts them from the store's catalogue |

- **Requests.** The browser only talks to its own site. `proxy.ts` throws away what a visitor claims in
  `X-Proxy-Secret` and `X-Client-Ip`, fills in both, and passes the request on to the backend.
- **Motion.** Pages are complete without it. It runs once per event, never blocks a control, and stops when the visitor
  switches it off or the device asks for less motion.

Layout and motion parts are adapted from MIT-licensed templates by 8B: see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
