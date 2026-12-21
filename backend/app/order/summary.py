from uuid import UUID

from app.order import service
from app.order.model import Summary
from app.platform import clock, db

# The rate counts only answers to recorded messages; a shopper can also answer from a link that was copied by hand.
_COUNTS = """
  SELECT count(*) FILTER (WHERE status = 'on_hold')   AS on_hold,
         count(*) FILTER (WHERE status = 'released')  AS released,
         count(*) FILTER (WHERE status = 'cancelled') AS cancelled,
         count(*) FILTER (WHERE attention <> 'none')  AS needs_attention,
         count(message_sent_at)                       AS messages_sent,
         count(answered_at)                           AS answered,
         count(answered_at - message_sent_at)         AS answered_messages,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM answered_at - message_sent_at) / 60)
                                                      AS median_minutes,
         count(*) FILTER (WHERE current_variant_id <> ordered_variant_id) AS swaps
    FROM orders WHERE workspace_id = %s
"""
_LIVE_TRYONS = """
  SELECT count(*) AS n FROM tryon t JOIN orders o ON o.id = t.order_id
   WHERE o.workspace_id = %s AND t.source = 'live' AND t.finished_at IS NOT NULL AND t.error_code IS NULL
"""


def summary(workspace_id: UUID) -> Summary:
    with db.tx() as c:
        service.tick_due(c, clock.now(), workspace_id)
        n = c.execute(_COUNTS, (workspace_id,)).fetchone()
        live = c.execute(_LIVE_TRYONS, (workspace_id,)).fetchone()["n"]
        rto = c.execute("SELECT rto_cost_inr FROM workspace WHERE id = %s", (workspace_id,)).fetchone()["rto_cost_inr"]
    answered_messages, median = n.pop("answered_messages"), n.pop("median_minutes")
    return Summary(
        **n,
        answer_rate=round(answered_messages / n["messages_sent"], 3) if n["messages_sent"] else None,
        median_minutes_to_answer=None if median is None else round(median, 1),
        dispatches_avoided=n["cancelled"],
        avoided_cost_inr=n["cancelled"] * rto,
        rto_cost_inr=rto,
        live_tryons=live,
    )
