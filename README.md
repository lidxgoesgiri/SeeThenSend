# SeeThenSend

**See it on you, then we send it.**

A cash-on-delivery order waits until the shopper has seen the garment being worn, on a model or on her own photo, and
has answered: send it, change the colour, or cancel. Only then does the parcel leave the store.

Work in progress for HackTheFashion Global'26. Try-on pictures come from the [Clothsy AI](https://clothsyai.fabricvton.com)
try-on API.

## Repository

| Folder | What it holds |
|---|---|
| [`api/`](api/openapi.yaml) | The OpenAPI 3.1 contract. It is changed first; tests check every response against it. |
| [`backend/`](backend/README.md) | FastAPI service with Postgres |
| [`docs/`](docs/experiment-protocol.md) | The protocol of a small study: are people surer about a parcel after seeing the garment worn? |

## Earlier work

The error format, link signing, request envelope and contract test are adapted from my earlier project
[Proofroom](https://github.com/lidxgoesgiri/proofroom). Everything else was written for this event.

## Licence

[MIT](LICENSE)
