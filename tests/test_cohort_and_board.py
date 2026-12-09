import time

from glasshouse.build_copiers import board
from glasshouse.cohort import select
from glasshouse.exposure import short_hash
from glasshouse.hl import RateLimiter


def row(addr, value):
    return {"ethAddress": addr, "accountValue": str(value)}


def test_cohort_select_filters_sorts_and_drops_vaults():
    rows = [row("0xA", 5e6), row("0xB", 2e6), row("0xC", 5e5), row("0xV", 9e9)]
    assert select(rows, {"0xv"}, min_value=1e6, cap=10) == ["0xa", "0xb"]
    assert select(rows, set(), min_value=1e6, cap=1) == ["0xv"]


def test_board_ranks_by_median_lag_and_applies_minimum():
    rows = [
        ("0xslow", 1, 1, 30, 2, 1, [10.0] * 30),
        ("0xfast", 2, 2, 25, 3, 0, [0.5] * 20 + [3.0] * 5),
        ("0xfew", 1, 1, 5, 0, 0, [0.1] * 5),
    ]
    top, eligible = board(rows, min_matched=20, top=10)
    assert eligible == 2
    assert [r["id"] for r in top] == [short_hash("0xfast"), short_hash("0xslow")]
    assert top[0]["rank"] == 1 and top[0]["median_s"] == 0.5
    assert top[0]["within_1s"] == 0.8
    assert "0xfast" not in repr(top)


def test_rate_limiter_spaces_requests():
    lim = RateLimiter(weight_per_min=600)  # 10 weight per second, burst 100
    lim.tokens = 0
    t = time.monotonic()
    lim.take(5)
    assert time.monotonic() - t >= 0.4
