import hashlib

import pytest

from glasshouse.exposure import aggregate, heat_bins, liq_distance, parse_positions, short_hash, sig


def state(*positions):
    return {"assetPositions": [{"type": "oneWay", "position": p} for p in positions]}


def pos(coin, szi, entry, liq, lev=10, value=None):
    return {"coin": coin, "szi": str(szi), "entryPx": str(entry), "liquidationPx": None if liq is None else str(liq),
            "positionValue": str(value if value is not None else abs(szi) * entry), "leverage": {"type": "cross", "value": lev}}


def test_sig_rounds_to_significant_figures():
    assert sig(123456.0, 4) == 123500.0
    assert sig(0.00123456, 3) == 0.00123
    assert sig(-98765.0, 2) == -99000.0
    assert sig(None) is None and sig(0) == 0


def test_short_hash_is_sha256_prefix_and_case_insensitive():
    a = "0xAbC0000000000000000000000000000000000001"
    assert short_hash(a) == hashlib.sha256(a.lower().encode()).hexdigest()[:8]
    assert short_hash(a, 16) == short_hash(a.lower(), 16)


def test_parse_positions_skips_flat_and_reads_fields():
    st = state(pos("BTC", 2, 50000, 40000), pos("ETH", 0, 3000, None), pos("SOL", -100, 150, None, lev=3))
    out = parse_positions(st)
    assert [p["coin"] for p in out] == ["BTC", "SOL"]
    assert out[0]["liq"] == 40000 and out[0]["lev"] == 10
    assert out[1]["szi"] == -100 and out[1]["liq"] is None


def test_liq_distance_sign():
    assert liq_distance(90, 100) == pytest.approx(-0.10)  # a long liquidates below the mark
    assert liq_distance(110, 100) == pytest.approx(0.10)  # a short liquidates above
    assert liq_distance(None, 100) is None and liq_distance(5, 0) is None


def test_aggregate_totals_use_live_mark():
    states = [state(pos("BTC", 1, 50000, 48000)), state(pos("BTC", -2, 52000, 60000), pos("ETH", 10, 3000, None)), state()]
    agg = aggregate(states, {"BTC": 50000.0, "ETH": 3000.0})
    t = agg["totals"]
    assert t["positions"] == 3
    assert t["accounts_with_positions"] == 2
    assert t["notional_usd"] == pytest.approx(3 * 50000 + 10 * 3000)
    assert t["liq_prices_visible"] == 2
    assert t["liq_within_5pct"] == 1  # 48000 is 4% under 50000; 60000 is 20% over
    assert t["liq_within_10pct"] == 1
    btc = agg["coins"]["BTC"]
    assert btc["long"] == 1 and btc["short"] == 1
    assert list(agg["coins"]) == ["BTC", "ETH"]  # sorted by notional
    assert all(a is not None for a, _, _ in btc["pos"])


def test_aggregate_never_stores_addresses():
    st = state(pos("BTC", 1, 50000, 48000))
    st["user"] = "0x" + "1" * 40
    blob = repr(aggregate([st], {"BTC": 50000.0}))
    assert "0x1111" not in blob


def test_heat_bins_place_liquidations_by_distance():
    bins = heat_bins([[1.0, 95.0, 10], [-2.0, 112.0, 5], [1.0, None, 3], [1.0, 10.0, 1]], mark=100.0, step=0.025, span=0.5)
    assert len(bins) == 40
    assert bins[18] == pytest.approx(100.0)  # -5% falls in [-5%, -2.5%)
    assert bins[24] == pytest.approx(200.0)  # +12% falls in [+10%, +12.5%)
    assert sum(bins) == pytest.approx(300.0)  # None and -90% are left out
