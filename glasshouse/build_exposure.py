"""Snapshot the tracked cohort's open positions into site/data/exposure.json.

Usage:  python -m glasshouse.build_exposure [--out site/data] [--limit N] [--history-url URL]

Reads only public endpoints. Writes aggregates only: no address is saved."""
from __future__ import annotations

import argparse
import json
import time
import urllib.error
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import cohort, hl
from .exposure import aggregate

IST = timezone(timedelta(hours=5, minutes=30))
HISTORY_MAX = 24 * 14  # two weeks at hourly runs


def fetch_states(addrs: list[str], workers: int = 6) -> tuple[list[dict], int]:
    failed = 0

    def one(a):
        nonlocal failed
        try:
            return hl.info({"type": "clearinghouseState", "user": a})
        except Exception:
            failed += 1
            return None

    with ThreadPoolExecutor(workers) as ex:
        states = [s for s in ex.map(one, addrs) if s]
    return states, failed


def load_history(path: Path, url: str | None) -> list:
    if url:
        try:
            return hl.get(url, timeout=20)
        except (urllib.error.URLError, ValueError, TimeoutError):
            pass
    if path.exists():
        try:
            return json.loads(path.read_text())
        except ValueError:
            return []
    return []


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="site/data")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--history-url", default=None)
    a = ap.parse_args(argv)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    addrs, meta = cohort.build()
    if a.limit:
        addrs = addrs[: a.limit]
        meta["size"] = len(addrs)
    marks = hl.marks()
    states, failed = fetch_states(addrs)
    agg = aggregate(states, marks)
    now = datetime.now(timezone.utc)
    meta.update({"read": len(states), "failed": failed})
    doc = {
        "generated_unix": int(now.timestamp()),
        "generated_utc": now.strftime("%Y-%m-%d %H:%M UTC"),
        "generated_ist": now.astimezone(IST).strftime("%d %b %Y, %H:%M IST"),
        "source": "api.hyperliquid.xyz/info clearinghouseState + metaAndAssetCtxs; stats-data.hyperliquid.xyz leaderboard and vaults",
        "cohort": meta,
        "marks": {k: marks[k] for k in agg["coins"] if k in marks},
        "build_seconds": round(time.time() - t0, 1),
        **agg,
    }
    (out / "exposure.json").write_text(json.dumps(doc, separators=(",", ":")))
    hist = load_history(out / "history.json", a.history_url)
    hist.append([doc["generated_unix"], doc["totals"]["notional_usd"], doc["totals"]["liq_prices_visible"], doc["totals"]["positions"], meta["read"]])
    hist = sorted({h[0]: h for h in hist}.values())[-HISTORY_MAX:]
    (out / "history.json").write_text(json.dumps(hist, separators=(",", ":")))
    t = doc["totals"]
    print(f"cohort {meta['size']} read {meta['read']} failed {failed}; positions {t['positions']}; "
          f"notional ${t['notional_usd']:,.0f}; liq visible {t['liq_prices_visible']}; {doc['build_seconds']}s")


if __name__ == "__main__":
    main()
