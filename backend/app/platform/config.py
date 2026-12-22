import os
from collections.abc import Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime

__all__ = ["Settings", "current", "load", "problems", "replace"]

VERSION, API = "0.1.0", "/api/v1"
CONSENT_VERSION, EXPERIMENT_CONSENT_VERSION = "2026-12-22", "2026-12-22-2"
CONSENT_TEXT = (  # a new text needs a new version, because the version is stored with every photo
    "I am 18 or older and this is a photo of me. I agree that it is sent to Clothsy AI to create a preview of me"
    " wearing this item. Anyone who has this link, including the store that sent it, can see these pictures."
    " SeeThenSend deletes my photo and the previews 24 hours after I answer (24 hours from now if I already have), or"
    " after 7 days at the latest, and I can delete them here at any time. Database backups may keep a copy for a short"
    " time after that. Clothsy AI keeps its own copy for up to 35 days."
)
EXPERIMENT_CONSENT_TEXT = (  # the same rule: every answer belongs to the text that was shown
    "This is a short study with six pretend orders. Nothing is bought or sent. I am a person aged 18 or older and I"
    " answer for myself. My answers are anonymous and will be published only as totals. I can stop at any time by"
    " closing this page."
)

WORKSPACE_TTL_DAYS, WORKSPACE_TOUCH_MINUTES = 14, 10
MAX_ORDERS_PER_WORKSPACE = 50
MAX_WORKSPACES, MAX_WORKSPACES_PER_HOUR, MAX_SESSIONS_PER_HOUR = 5000, 600, 1000
WORKSPACES_PER_VISITOR_HOUR, STUDY_SESSIONS_PER_VISITOR_HOUR, REQUESTS_PER_TOKEN_MINUTE = 20, 30, 120

UPLOAD_MAX_BYTES = 4 * 1024 * 1024  # below Vercel's 4.5 MB body limit
PHOTO_MAX_PIXELS = 40_000_000
PHOTO_LONG_SIDE, PHOTO_MIN_SHORT_SIDE, PHOTO_JPEG_QUALITY = 1600, 400, 88
PHOTO_TTL_DAYS, PHOTO_TTL_AFTER_ANSWER_HOURS = 7, 24
IMAGE_URL_TTL_S = 600
UPLOADS_PER_ORDER_HOUR, WRONG_CODES_PER_VISITOR_HOUR = 6, 10
RESULT_MAX_BYTES, SERVE_MAX_BYTES = 8 * 1024 * 1024, 4 * 1024 * 1024

TRYON_MAX_PER_ORDER, TRYON_MAX_PER_WORKSPACE_DAY, TRYON_MAX_ROWS_PER_ORDER = 2, 2, 6
POLL_BASE_S, POLL_MAX_S = 2.5, 60
POLL_PER_INFLIGHT_S = 1.2  # all try-ons together ask at most 50 times a minute; the account may 60 times
WORK_LEASE_S = 60  # equals the function's maxDuration
QUEUE_GIVE_UP_S, START_GIVE_UP_S, SLOW_AFTER_S, SLOW_POLL_S, RENDER_GIVE_UP_S = 180, 3600, 180, 15, 600
RESULT_GIVE_UP_S = 23 * 3600  # Clothsy keeps a finished picture for 24 hours
RETRY_S = 10
UPLOAD_MIN_LEFT_HOURS = 2  # Clothsy forgets an upload after 24 hours
EVIDENCE_MAX_POLL_GAP_MS, EVIDENCE_MAX_POLL_GAP_SHARE = 7500, 0.10  # a pause of 2.5 s and the longest answer, 5 s

DRIFT_MAX_DE00, ZONE_CHANGE_DE76, ZONE_MIN_SHARE, CLUSTER_MIN_SHARE = 8.0, 12.0, 0.03, 0.10
EXPERIMENT_TRIALS, EXPERIMENT_MIN_PEOPLE = 6, 10
EXPERIMENT_ENDS_AT = datetime(2026, 12, 29, 12, tzinfo=UTC)  # chosen before the first answer, so results cannot move it

_HOSTED = ("VERCEL", "RENDER", "FLY_APP_NAME", "RAILWAY_ENVIRONMENT", "K_SERVICE")
_LOCAL = {  # never used when hosted: a public default secret would let anyone forge a token
    "DATABASE_URL": "postgresql://postgres:postgres@127.0.0.1:5433/sts",
    "HMAC_SECRET": "dev-only-secret",
    "CLOTHSY_MODE": "mock",
    "CRON_SECRET": "dev-cron-secret",
    "PUBLIC_APP_URL": "http://localhost:3000",
    "ALLOWED_ORIGINS": "http://localhost:3000",
}


@dataclass(frozen=True)
class Settings:
    hosted: bool
    database_url: str = field(repr=False)
    hmac_secret: str = field(repr=False)
    cron_secret: str = field(repr=False)
    proxy_secret: str = field(repr=False)
    clothsy_api_key: str = field(repr=False)
    live_access_code: str = field(repr=False)
    clothsy_mode: str
    live_daily_cap: int
    live_reserved_credits: int
    public_app_url: str
    allowed_origins: tuple[str, ...]


def load(env: Mapping[str, str]) -> Settings:
    hosted = any(env.get(name) for name in _HOSTED)
    defaults = {} if hosted else _LOCAL

    def get(name: str) -> str:
        return (env.get(name) or defaults.get(name, "")).strip()

    def whole(name: str, default: str) -> int:
        number = get(name) or default
        return int(number) if number.isdecimal() else -1

    return Settings(
        hosted=hosted,
        database_url=get("DATABASE_URL"),
        hmac_secret=get("HMAC_SECRET"),
        cron_secret=get("CRON_SECRET"),
        proxy_secret=get("PROXY_SECRET"),
        clothsy_api_key=get("CLOTHSY_API_KEY"),
        live_access_code=get("LIVE_ACCESS_CODE"),
        clothsy_mode=get("CLOTHSY_MODE"),
        live_daily_cap=whole("LIVE_DAILY_CAP", "4"),
        live_reserved_credits=whole("LIVE_RESERVED_CREDITS", "4"),
        public_app_url=get("PUBLIC_APP_URL").rstrip("/"),
        allowed_origins=tuple(o.strip() for o in get("ALLOWED_ORIGINS").split(",") if o.strip()),
    )


def problems(s: Settings) -> list[str]:
    """What stops this configuration from running. Names variables, never their values."""
    found = []
    if s.clothsy_mode not in ("live", "mock", "off"):
        found.append("CLOTHSY_MODE must be live, mock or off")
    if s.live_daily_cap < 0:
        found.append("LIVE_DAILY_CAP must be a whole number")
    if s.live_reserved_credits < 0:
        found.append("LIVE_RESERVED_CREDITS must be a whole number")
    if s.clothsy_mode == "live":
        if not s.clothsy_api_key:
            found.append("CLOTHSY_API_KEY is needed when CLOTHSY_MODE is live")
        if len(s.live_access_code) < 12:
            found.append("LIVE_ACCESS_CODE needs 12 or more characters when CLOTHSY_MODE is live")
    if (s.hosted or s.proxy_secret) and len(s.proxy_secret) < 32:
        found.append("PROXY_SECRET needs 32 or more characters")
    if s.hosted:
        if len(s.hmac_secret) < 32:
            found.append("HMAC_SECRET needs 32 or more characters")
        if len(s.cron_secret) < 16:
            found.append("CRON_SECRET needs 16 or more characters")
        if not s.database_url:
            found.append("DATABASE_URL is empty")
        if not s.public_app_url:
            found.append("PUBLIC_APP_URL is empty")
        if s.clothsy_mode == "mock":
            found.append("CLOTHSY_MODE=mock is for local use only")
    return found


_active: Settings | None = None


def current() -> Settings:
    global _active
    if _active is None:
        _active = load(os.environ)
    return _active
