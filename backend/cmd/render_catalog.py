"""uv run --env-file .env python cmd/render_catalog.py: make the recorded try-ons of the catalogue with the real engine.

Without --yes it only shows what is missing. Every start costs a credit."""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.platform import clothsy, config
from app.tryon import recorder


def show(jobs: list[recorder.Job]) -> None:
    for job in jobs:
        e = job.entry
        if e.status == "ready":
            state = f"ready, {e.verdict}, colour off by {e.drift_de00}, {e.latency_ms / 1000:.0f} s"
        elif e.status == "failed":
            state = f"failed, {e.error_code}"
        else:
            state = "running" if e.clothsy_tryon_id else "missing"
        print(f"  {job.name:24}{state}")


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--yes", action="store_true", help="make them; needs --max-credits")
parser.add_argument("--max-credits", type=int, metavar="N", help="start at most N")
which = parser.add_mutually_exclusive_group()
which.add_argument("--only", type=int, metavar="N", help="the first N; three show three different products")
which.add_argument("--retry", nargs="+", default=[], choices=[j.name for j in recorder.plan()], metavar="NAME")
args = parser.parse_args()
if args.yes and args.max_credits is None:
    parser.error("--yes needs --max-credits")

jobs = [j for j in recorder.plan(args.retry) if not args.retry or j.name in args.retry][: args.only]
show(jobs)
key = config.current().clothsy_api_key
if not key:
    sys.exit("CLOTHSY_API_KEY is not set, so nothing can be made.")
engine = clothsy.Client(key)
try:
    needed = sum(j.entry.status == "pending" and not j.entry.clothsy_tryon_id for j in jobs)
    print(f"{needed} credits needed, {engine.account()} left")
    if args.yes:
        for line in recorder.run(engine, jobs, args.max_credits):
            print(line, flush=True)
        show(jobs)
except clothsy.Temporary as err:
    sys.exit(f"Clothsy does not answer: {err}. Nothing is lost, and running this again later goes on from here.")
except (clothsy.Refused, ValueError) as err:
    sys.exit(f"Stopped: {err}")
