"""One private demo store per visitor. Whoever holds the token is the store."""

from datetime import datetime, timedelta
from typing import Annotated, Any
from uuid import UUID

from fastapi import Depends, Request

from app.order import service as orders
from app.platform import clock, config, db, ratelimit, signing
from app.platform.apperr import unauthorized
from app.workspace import seed
from app.workspace.model import Settings

_TTL = timedelta(days=config.WORKSPACE_TTL_DAYS)
_TOUCH = timedelta(minutes=config.WORKSPACE_TOUCH_MINUTES)


def _owner(request: Request) -> UUID:
    """The workspace of the token. Using it moves its expiry, written at most every ten minutes."""
    workspace_id = signing.read("workspace", signing.bearer(request))
    if workspace_id is None:
        raise unauthorized()
    ratelimit.hit("token", str(workspace_id), config.REQUESTS_PER_TOKEN_MINUTE, window_s=60)
    now = clock.now()
    with db.tx() as c:
        found = c.execute(
            "SELECT expires_at FROM workspace WHERE id = %s AND expires_at > %s", (workspace_id, now)
        ).fetchone()
        if found is None:
            raise unauthorized()
        if found["expires_at"] < now + _TTL - _TOUCH:
            c.execute("UPDATE workspace SET expires_at = %s WHERE id = %s", (now + _TTL, workspace_id))
    return workspace_id


Owner = Annotated[UUID, Depends(_owner)]


def create() -> tuple[UUID, datetime, list[orders.Row]]:
    now = clock.now()
    with db.tx() as c:
        ratelimit.everyone(c, "workspace", config.MAX_WORKSPACES_PER_HOUR)
        # A full server turns nobody away. It drops a store that no one came back to, or else the one that was not used
        # for the longest time.
        c.execute(
            "DELETE FROM workspace WHERE id IN (SELECT id FROM workspace"
            " ORDER BY expires_at > created_at + %(ttl)s, expires_at"
            " LIMIT GREATEST(0, (SELECT count(*) FROM workspace) - %(others)s))",
            {"ttl": _TTL, "others": config.MAX_WORKSPACES - 1},
        )
        made = c.execute(
            "INSERT INTO workspace (created_at, expires_at) VALUES (%s, %s) RETURNING *", (now, now + _TTL)
        ).fetchone()
        seed.fill(c, made, now)
        return made["id"], made["expires_at"], orders.board(c, made["id"], now)


def drop_expired(limit: int) -> int:
    """Delete stores that nobody used for two weeks, with everything in them."""
    with db.tx() as c:
        # The time is compared twice, because a store may come back into use while this waits for its row.
        return c.execute(
            "DELETE FROM workspace WHERE expires_at <= %(now)s AND id IN"
            " (SELECT id FROM workspace WHERE expires_at <= %(now)s ORDER BY expires_at LIMIT %(limit)s)",
            {"now": clock.now(), "limit": limit},
        ).rowcount


def settings(workspace_id: UUID) -> dict[str, Any]:
    with db.tx() as c:
        return c.execute(
            "SELECT answer_window_minutes, no_answer_action, hold_min_total_inr, rto_cost_inr"
            " FROM workspace WHERE id = %s",
            (workspace_id,),
        ).fetchone()


def change_settings(workspace_id: UUID, new: Settings) -> None:
    with db.tx() as c:
        c.execute(
            "UPDATE workspace SET answer_window_minutes = %(answer_window_minutes)s,"
            " no_answer_action = %(no_answer_action)s, hold_min_total_inr = %(hold_min_total_inr)s,"
            " rto_cost_inr = %(rto_cost_inr)s WHERE id = %(id)s",
            {**new.model_dump(), "id": workspace_id},
        )
