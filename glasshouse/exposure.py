"""Pure functions: turn clearinghouseState replies into anonymous aggregates.

Nothing here keeps an address. Positions are stored per coin as rounded
(size, liquidation price, leverage) triples so the browser can re-mark them live."""
from __future__ import annotations

import hashlib
import math
from statistics import median


def sig(x: float | None, digits: int = 4) -> float | None:
    """Round to significant figures, so a stored position is a bucket, not a fingerprint."""
    if x is None or x == 0 or not math.isfinite(x):
        return x
    return round(x, digits - 1 - int(math.floor(math.log10(abs(x)))))


def short_hash(address: str, n: int = 8) -> str:
    """Anonymous id: first n hex chars of sha256(lower-case address)."""
    return hashlib.sha256(address.strip().lower().encode()).hexdigest()[:n]


def parse_positions(state: dict) -> list[dict]:
    """Open perp positions from one clearinghouseState reply."""
    out = []
    for ap in state.get("assetPositions") or []:
        p = ap.get("position") or {}
        szi = float(p.get("szi") or 0)
        if szi == 0:
            continue
        liq = p.get("liquidationPx")
        lev = (p.get("leverage") or {}).get("value")
        out.append({
            "coin": p["coin"],
            "szi": szi,
            "entry": float(p.get("entryPx") or 0),
            "notional": abs(float(p.get("positionValue") or 0)),
            "liq": float(liq) if liq not in (None, "") else None,
            "lev": float(lev) if lev is not None else None,
        })
    return out


def liq_distance(liq: float | None, mark: float | None) -> float | None:
    """Signed fractional distance of a liquidation price from the mark: (liq - mark) / mark."""
    if liq is None or not mark or liq <= 0:
        return None
    return (liq - mark) / mark


def aggregate(states: list[dict], marks: dict[str, float]) -> dict:
    """Aggregate many accounts' positions into per-coin rounded triples and totals."""
    coins: dict[str, dict] = {}
    accounts_with_positions = 0
    total_notional = 0.0
    n_pos = n_liq = within5 = within10 = 0
    levs = []
    for st in states:
        pos = parse_positions(st)
        if pos:
            accounts_with_positions += 1
        for p in pos:
            mark = marks.get(p["coin"])
            c = coins.setdefault(p["coin"], {"mark": mark, "long": 0, "short": 0, "long_usd": 0.0, "short_usd": 0.0, "pos": []})
            usd = abs(p["szi"]) * mark if mark else p["notional"]
            side = "long" if p["szi"] > 0 else "short"
            c[side] += 1
            c[side + "_usd"] += usd
            c["pos"].append([sig(p["szi"]), sig(p["liq"], 5), sig(p["lev"], 2)])
            total_notional += usd
            n_pos += 1
            if p["lev"]:
                levs.append(p["lev"])
            d = liq_distance(p["liq"], mark)
            if d is not None:
                n_liq += 1
                within5 += abs(d) <= 0.05
                within10 += abs(d) <= 0.10
    for c in coins.values():
        c["long_usd"] = round(c["long_usd"], 2)
        c["short_usd"] = round(c["short_usd"], 2)
        c["pos"].sort(key=lambda r: -abs(r[0]))
    return {
        "totals": {
            "notional_usd": round(total_notional, 2),
            "positions": n_pos,
            "liq_prices_visible": n_liq,
            "liq_within_5pct": within5,
            "liq_within_10pct": within10,
            "accounts_with_positions": accounts_with_positions,
            "median_leverage": median(levs) if levs else None,
        },
        "coins": dict(sorted(coins.items(), key=lambda kv: -(kv[1]["long_usd"] + kv[1]["short_usd"]))),
    }


def heat_bins(pos: list[list], mark: float, step: float = 0.025, span: float = 0.5) -> list[float]:
    """Notional (at mark) of liquidation prices per distance bin, from -span to +span."""
    n = int(round(2 * span / step))
    bins = [0.0] * n
    for szi, liq, _lev in pos:
        d = liq_distance(liq, mark)
        if d is None or abs(d) >= span:
            continue
        i = min(n - 1, int(math.floor((d + span) / step + 1e-9)))  # epsilon keeps bin edges stable
        bins[i] += abs(szi) * mark
    return bins
