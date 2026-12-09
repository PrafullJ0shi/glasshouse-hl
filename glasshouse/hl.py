"""Small client for the public Hyperliquid info API. No keys.

The API allows 1,200 request weight a minute per IP. clearinghouseState and l2Book
weigh 2, metaAndAssetCtxs 20. The limiter below stays well under that budget."""
from __future__ import annotations

import json
import threading
import time
import urllib.error
import urllib.request

INFO_URL = "https://api.hyperliquid.xyz/info"
LEADERBOARD_URL = "https://stats-data.hyperliquid.xyz/Mainnet/leaderboard"
VAULTS_URL = "https://stats-data.hyperliquid.xyz/Mainnet/vaults"
UA = "glasshouse-hl/0.1 (+https://github.com/PrafullJ0shi/glasshouse-hl)"


class RateLimiter:
    """Token bucket over request weight per minute."""

    def __init__(self, weight_per_min: float = 800.0):
        self.rate = weight_per_min / 60.0
        self.capacity = weight_per_min / 6.0
        self.tokens = self.capacity
        self.last = time.monotonic()
        self.lock = threading.Lock()

    def take(self, weight: float) -> None:
        while True:
            with self.lock:
                now = time.monotonic()
                self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)
                self.last = now
                if self.tokens >= weight:
                    self.tokens -= weight
                    return
                wait = (weight - self.tokens) / self.rate
            time.sleep(wait)


LIMITER = RateLimiter()


def _request(url: str, body: dict | None = None, timeout: float = 30.0):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json", "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


def info(body: dict, weight: float = 2.0, retries: int = 5):
    """POST to /info with rate limiting and backoff on 429 or network errors."""
    delay = 2.0
    for attempt in range(retries):
        LIMITER.take(weight)
        try:
            return _request(INFO_URL, body)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503, 504) or attempt == retries - 1:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == retries - 1:
                raise
        time.sleep(delay)
        delay *= 2


def get(url: str, timeout: float = 90.0):
    return _request(url, None, timeout)


def marks() -> dict[str, float]:
    """Current mark price per perp coin, from metaAndAssetCtxs."""
    meta, ctxs = info({"type": "metaAndAssetCtxs"}, weight=20)
    out = {}
    for asset, ctx in zip(meta["universe"], ctxs):
        px = ctx.get("markPx")
        if px is not None and not asset.get("isDelisted"):
            out[asset["name"]] = float(px)
    return out
