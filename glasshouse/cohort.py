"""The tracked cohort: accounts on Hyperliquid's public leaderboard with at least
$1M account value, vaults excluded, capped by account value. Rebuilt on every run,
so anyone can reproduce it; the address list itself is never written to disk."""
from __future__ import annotations

from . import hl

MIN_ACCOUNT_VALUE = 1_000_000
CAP = 2500


def select(rows: list[dict], vault_addresses: set[str], min_value: float = MIN_ACCOUNT_VALUE, cap: int = CAP) -> list[str]:
    keep = []
    for r in rows:
        a = r["ethAddress"].lower()
        if a in vault_addresses:
            continue
        av = float(r.get("accountValue") or 0)
        if av >= min_value:
            keep.append((av, a))
    keep.sort(reverse=True)
    return [a for _, a in keep[:cap]]


def build() -> tuple[list[str], dict]:
    rows = hl.get(hl.LEADERBOARD_URL)["leaderboardRows"]
    vaults = {v["summary"]["vaultAddress"].lower() for v in hl.get(hl.VAULTS_URL)}
    addrs = select(rows, vaults)
    meta = {
        "rule": f"Public Hyperliquid leaderboard accounts with account value >= ${MIN_ACCOUNT_VALUE:,}, vaults excluded, top {CAP} by account value",
        "leaderboard_rows": len(rows),
        "vaults_excluded": len(vaults),
        "size": len(addrs),
    }
    return addrs, meta
