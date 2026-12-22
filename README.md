# SeeThenSend

**See it on you, then we send it.**

A cash-on-delivery order waits until the shopper has seen the garment being worn, on a model or on her own photo, and
has answered: send it, change the colour, or cancel. Only then does the parcel leave the store.

**Try it at [seethensend.vercel.app](https://seethensend.vercel.app).** It opens a demo store with six example orders. There
is nothing to sign up for, and no message goes out by itself.

Work in progress for HackTheFashion Global'26. Try-on pictures come from the [Clothsy AI](https://clothsyai.fabricvton.com)
try-on API.

## Repository

| Folder | What it holds |
|---|---|
| [`api/`](api/openapi.yaml) | The OpenAPI 3.1 contract. It is changed first; tests check every response against it. |
| [`backend/`](backend/README.md) | FastAPI service with Postgres |
| [`frontend/`](frontend/README.md) | Next.js site: the store's board and the shopper's page |
| [`docs/`](docs/experiment-protocol.md) | The protocol of a small study: are people surer about a parcel after seeing the garment worn? |
| [`evidence/`](evidence/live-loop.json) | What was measured on the hosted site |

## Earlier work

The error format, link signing, request envelope and contract test are adapted from my earlier project
[Proofroom](https://github.com/lidxgoesgiri/proofroom). Parts of the site's layout and motion are adapted from the
MIT-licensed [8B website templates](frontend/THIRD_PARTY_NOTICES.md). Everything else was written for this event.

## Licence

[MIT](LICENSE)
