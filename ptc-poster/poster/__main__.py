import argparse
import json
from pathlib import Path
import re
import sqlite3
import sys
from time import sleep

from .adapters import PLATFORMS
from .store import Store
from .sync import run_once

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ("TOKEN", "ACTOR_ID", "GRAPH_VERSION", "PRIVACY", "AUDITED", "MADE_FOR_KIDS")


def main():
    parser = argparse.ArgumentParser(description="Patrick Tech posting worker (dry-run by default)")
    subparsers = parser.add_subparsers(dest="command", required=True)
    subparsers.add_parser("status")
    run = subparsers.add_parser("run")
    mode = run.add_mutually_exclusive_group(required=True)
    mode.add_argument("--once", action="store_true")
    mode.add_argument("--loop", action="store_true")
    run.add_argument("--interval", type=int, default=300)
    run.add_argument("--live", action="store_true")
    args = parser.parse_args()
    if args.command == "run" and args.interval < 1:
        run.error("--interval must be positive")

    for folder in ("inbox/media", "outbox", "data"):
        (ROOT / folder).mkdir(parents=True, exist_ok=True)
    store = Store(ROOT)
    try:
        if args.command == "status":
            print(json.dumps(store.counts(), sort_keys=True))
            return 0
        settings = {}
        if args.live:
            from dotenv import dotenv_values
            settings = dotenv_values(ROOT / ".env", interpolate=False)

        def config_for(channel_id):
            prefix = "PTC_" + re.sub(r"[^A-Z0-9]", "_", channel_id.upper()) + "_"
            return {field: settings.get(prefix + field) or "" for field in FIELDS}

        while True:
            try:
                counts = run_once(ROOT, store, live=args.live, publishers=PLATFORMS, config_for=config_for)
                print(json.dumps({"mode": "live" if args.live else "dry-run", **counts}), flush=True)
            except (OSError, ValueError, sqlite3.Error):
                print("Không đọc được queue hoặc không ghi được SQLite/outbox.", file=sys.stderr, flush=True)
                if args.once:
                    return 1
            if args.once:
                return 0
            sleep(args.interval)
    except KeyboardInterrupt:
        return 0
    finally:
        store.close()


if __name__ == "__main__":
    raise SystemExit(main())
