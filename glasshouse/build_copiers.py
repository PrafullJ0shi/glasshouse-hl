"""Copy-bot leaderboard and leader lookup, from the 30-day copier-pair study.

Input: a local DuckDB file built by the ShieldTX unlinkability study
(github.com/PrafullJ0shi/shieldtx-unlinkability, scripts/demand_prep.py and demand_copy.py)
from Hydromancer's public hyperliquid-reservoir fills, 19 Oct to 17 Nov 2026 UTC. The file is
~370 MB and stays local; this script writes only hashed ids and aggregates.

Rule (fixed in that study before results): a follower copies a leader when it opened the same coin
and side from flat 0 < lag <= 60 s after >= 10 of the leader's opening fills, and those after-matches
are >= 3x both the 60 s-before count and the count with the leader's times shifted +1 h.

Usage: python -m glasshouse.build_copiers --db path/to/demand.duckdb [--out site/data]"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from .exposure import short_hash

MIN_MATCHED = 20
BOARD = 1000  # every eligible follower; the page sorts and shows the top rows


def follower_rows(con) -> list[tuple]:
    """Per follower: pairs, leaders, matched leader entries, before/shift counts, first-reaction lags."""
    q = """
    WITH ev AS (
      SELECT p.follower, p.leader, l.order_id, min(f.t - l.t) / 1000.0 AS lag
      FROM copiers p
      JOIN le l ON l.address = p.leader
      JOIN entries f ON f.address = p.follower AND f.coin = l.coin AND f.side = l.side
                    AND f.t > l.t AND f.t <= l.t + 60000
      GROUP BY 1, 2, 3)
    SELECT follower, list(lag) FROM ev GROUP BY 1"""
    lags = dict(con.execute(q).fetchall())
    agg = con.execute("""SELECT follower, count(*), count(DISTINCT leader), sum(after_n), sum(before_n), sum(shift_n)
                         FROM copiers GROUP BY 1""").fetchall()
    return [(f, pairs, leaders, after, before, shift, lags.get(f, [])) for f, pairs, leaders, after, before, shift in agg]


def board(rows, min_matched: int = MIN_MATCHED, top: int = BOARD) -> list[dict]:
    out = []
    for f, pairs, leaders, after, before, shift, lags in rows:
        if after < min_matched or not lags:
            continue
        a = np.asarray(lags, dtype=float)
        out.append({
            "id": short_hash(f),
            "pairs": int(pairs),
            "matched": int(after),
            "before": int(before),
            "shifted": int(shift),
            "median_s": round(float(np.median(a)), 2),
            "p25_s": round(float(np.percentile(a, 25)), 2),
            "p75_s": round(float(np.percentile(a, 75)), 2),
            "within_1s": round(float((a <= 1).mean()), 3),
        })
    out.sort(key=lambda r: (r["median_s"], -r["matched"]))
    for i, r in enumerate(out, 1):
        r["rank"] = i
    return out[:top], len(out)


def main(argv=None):
    import duckdb

    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True)
    ap.add_argument("--out", default="site/data")
    a = ap.parse_args(argv)
    con = duckdb.connect(a.db, read_only=True)
    con.execute("SET threads=6")
    rows = follower_rows(con)
    top, eligible = board(rows)
    pair_lag = np.array([r[0] for r in con.execute("SELECT med_lag_s FROM copiers").fetchall()])
    all_first = np.concatenate([np.asarray(r[6], float) for r in rows if r[6]])
    n_pairs, n_leaders, n_followers = con.execute("SELECT count(*), count(DISTINCT leader), count(DISTINCT follower) FROM copiers").fetchone()
    placebo = con.execute("SELECT count(*) FROM placebo").fetchone()[0]
    cohort_n, cohort_active = con.execute("SELECT (SELECT count(*) FROM cohort), (SELECT count(DISTINCT address) FROM le)").fetchone()
    doc = {
        "window_utc": "2026-10-19 to 2026-11-17 (30 days)",
        "source": "Hydromancer/hyperliquid-reservoir public fills (CC BY 4.0); cohort = Herd of Top Traders verified tier",
        "rule": "same coin and side, opened from flat, 0-60 s after >= 10 leader entries, and >= 3x the 60 s-before and +1 h-shifted counts",
        "cohort": {"wallets": int(cohort_n), "with_entries": int(cohort_active)},
        "totals": {
            "pairs": int(n_pairs), "leaders": int(n_leaders), "followers": int(n_followers),
            "placebo_pairs": int(placebo),
            "pair_median_lag_s": {str(q): round(float(np.percentile(pair_lag, q)), 2) for q in (10, 25, 50, 75, 90)},
            "first_reaction_events": int(all_first.size),
            "first_reaction_median_s": round(float(np.median(all_first)), 2),
            "lag_hist_edges_s": [0, 1, 2, 5, 10, 20, 30, 45, 60],
            "lag_hist_pairs": np.histogram(pair_lag, bins=[0, 1, 2, 5, 10, 20, 30, 45, 60])[0].tolist(),
            "board_min_matched": MIN_MATCHED,
            "board_eligible": eligible,
        },
        "board": top,
    }
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "copiers.json").write_text(json.dumps(doc, indent=1))
    # Leader lookup for tool 1: 16-hex hashes only.
    led = con.execute("""SELECT leader, count(*), sum(after_n), median(med_lag_s), min(med_lag_s) FROM copiers GROUP BY 1""").fetchall()
    members = [short_hash(r[0], 16) for r in con.execute("SELECT DISTINCT address FROM le").fetchall()]
    look = {
        "window_utc": doc["window_utc"],
        "hash": "first 16 hex of sha256(lower-case address)",
        "leaders": {short_hash(l, 16): {"copiers": int(n), "matched": int(m), "median_pair_lag_s": round(float(med), 2), "fastest_pair_lag_s": round(float(mn), 2)} for l, n, m, med, mn in led},
        "cohort_with_entries": sorted(members),
    }
    (out / "leaders.json").write_text(json.dumps(look, separators=(",", ":")))
    t = doc["totals"]
    print(f"pairs {t['pairs']} leaders {t['leaders']} followers {t['followers']} placebo {t['placebo_pairs']} "
          f"pair median {t['pair_median_lag_s']['50']} s, first-reaction median {t['first_reaction_median_s']} s, board eligible {eligible}")


if __name__ == "__main__":
    main()
