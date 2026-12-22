"""uv run --env-file .env.production python cmd/smoke.py https://...: does the deployed service work?

It needs PROXY_SECRET and CRON_SECRET as the service has them. The demo stores it makes disappear by themselves."""

import argparse
import sys
from pathlib import Path

import httpx2

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.platform import config
from app.testkit import walk
from app.testkit.app import Remote

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("url", type=httpx2.URL, help="where the service is, without a path")
parser.add_argument("--live", action="store_true", help="also make a live try-on, which costs a credit")
args = parser.parse_args()
settings = config.current()
if args.url.scheme != "https" and args.url.host not in ("127.0.0.1", "localhost"):
    parser.error("the secrets may only travel over https")
if args.live and not settings.live_access_code:
    parser.error("--live needs LIVE_ACCESS_CODE")

where = {"base_url": args.url, "timeout": 60}  # the first request may have to wake up the database
site, stranger = Remote(**where, headers={"X-Proxy-Secret": settings.proxy_secret}), Remote(**where)
code = settings.live_access_code if args.live else ""
try:
    for line in walk.through(site, stranger, settings.cron_secret, code, walk.RealTime()):
        print(f"ok   {line}", flush=True)
except (AssertionError, httpx2.HTTPError) as err:
    sys.exit(f"FAIL {err}")
