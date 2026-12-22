"""Check every response a test sees against api/openapi.yaml, the source of truth."""

import re
from functools import cache
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator, FormatChecker

CONTRACT = Path(__file__).resolve().parents[3] / "api" / "openapi.yaml"
SECURITY_HEADERS = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
}


@cache
def spec() -> dict:
    return yaml.safe_load(CONTRACT.read_text(encoding="utf-8"))


@cache
def _routes() -> list[tuple[re.Pattern, str]]:
    # Literal paths first, so /images/{id} cannot swallow a longer literal path.
    paths = sorted(spec()["paths"], key=lambda p: p.count("{"))
    return [(re.compile("^" + re.sub(r"\{[^}]+\}", "[^/]+", p) + "$"), p) for p in paths]


def operations() -> set[tuple[str, str]]:
    verbs = {"get", "post", "put", "delete"}
    return {(m.upper(), path) for path, item in spec()["paths"].items() for m in item if m in verbs}


def _resolve(node: dict) -> dict:
    while "$ref" in node:
        target = spec()
        for part in node["$ref"].removeprefix("#/").split("/"):
            target = target[part]
        node = target
    return node


def check(method: str, path: str, response) -> None:
    for name, value in SECURITY_HEADERS.items():
        what = f"{method} {path}: {response.status_code} without the header {name}"
        assert response.headers.get(name) == value, f"{what}: {response.content[:200]}"
    assert response.headers.get("x-request-id"), f"{method} {path}: no request id"
    template = next((t for rx, t in _routes() if rx.match(path)), None)
    if template is None:
        return  # not one of ours: only the headers matter
    where = f"{method} {template}"
    declared = spec()["paths"][template].get(method.lower(), {}).get("responses", {}).get(str(response.status_code))
    assert declared is not None, f"{where} returned undeclared status {response.status_code}: {response.text[:200]}"
    content = _resolve(declared).get("content")
    if content is None:
        assert response.content == b"", f"{where}: {response.status_code} must have no body"
        return
    media = response.headers["content-type"].split(";")[0]
    assert media in content, f"{where}: {media} is not declared for {response.status_code}"
    if "json" not in media:
        return
    assert response.headers["cache-control"] == "private, no-store", f"{where}: response could be cached"
    schema = {**content[media]["schema"], "components": spec()["components"]}
    validator = Draft202012Validator(schema, format_checker=FormatChecker())
    errors = sorted(validator.iter_errors(response.json()), key=lambda e: [str(p) for p in e.path])
    assert not errors, f"{where}: " + "; ".join(f"{list(e.path)}: {e.message[:200]}" for e in errors[:5])
