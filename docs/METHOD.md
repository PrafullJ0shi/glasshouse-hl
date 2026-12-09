# Method

Glasshouse has four tools. All of them read public data only. This page lists exactly what each one reads, what it computes and what it cannot show.

## 01 · Am I being watched?

Runs entirely in the browser.

**Reads.** `clearinghouseState` (open perp positions, entry, size, leverage, liquidation price, account value), `userFills` with `aggregateByTime` (the latest 2,000 fills), `metaAndAssetCtxs` (mark prices), all from `https://api.hyperliquid.xyz/info`, plus `site/data/leaders.json` from this site.

**$ visible** is the sum over open positions of |size| × live mark.

**Exposure score**, 0 to 100. A heuristic for comparing accounts, not a probability.

| Part | Points | Formula |
|---|---|---|
| Size visible | 0–30 | 30 × clamp(log10(notional / $1k) / 5), so $1k = 0 and $100M = 30 |
| Liquidation proximity | 0–25 | notional-weighted mean over positions that show a liquidation price of 25 × clamp(1 − \|distance to liquidation\| / 30%) |
| Habit | 0–25 | 12.5 × share of fills in the most-traded coin + 12.5 × clamp((share of fills in the busiest six UTC hours − 25%) / 75%) × min(1, days spanned / 7); the whole part × min(1, fills / 20) |
| Followed | 0–20 | 5 per copier wallet found against this address in the 30-day study, capped at 20; 0 if the address was not studied |

Bands: under 25 low, 25–49 moderate, 50–74 high, 75 and over very high.

**Copy pressure, historical.** The page hashes the address in the browser (first 16 hex of SHA-256 of the lower-case address) and looks it up in `leaders.json`, which holds, per studied trader hash, the number of copier wallets found, their matched entries and the median and fastest pair reaction. The address itself is never sent anywhere but the Hyperliquid API.

**Copy pressure, live.** With the tab open, the page subscribes over WebSocket to `userFills` for the address and to `trades` for its open-position coins and its ten most-traded coins (up to 25 coins in all; a coin first seen during the watch is added then, with no "before" baseline for that fill). For each opening fill, it waits for the chosen window (5, 10, 30 or 60 s), then counts distinct wallets on the same side of trades in that coin in the window after the fill, against the same window before it. The trade feed does not say whether those wallets opened from flat, so "after" is an upper bound on copying, and "before" is the chance baseline.

## 02 · Live exposure ticker

**Cohort.** On each run, every account on the public leaderboard (`stats-data.hyperliquid.xyz/Mainnet/leaderboard`) with account value of at least $1M, minus every vault address (`/Mainnet/vaults`), capped at the 2,500 largest. The list is rebuilt each run and never written to disk.

**Snapshot.** `glasshouse/build_exposure.py` reads `clearinghouseState` for each cohort account under a request-weight limiter (800 a minute, under the 1,200 public limit) and writes `site/data/exposure.json`: per coin, rounded `[size, liquidation price, leverage]` triples (4, 5 and 2 significant figures) with no addresses, plus totals. `history.json` keeps one row per run for two weeks.

**Live.** The page polls `metaAndAssetCtxs` every 15 seconds and re-marks every stored position: notional = |size| × live mark, and the "within 5% / 10%" counts use the live mark. Positions themselves are as of the snapshot time printed on the page.

The GitHub Action `refresh and publish` rebuilds the snapshot every two hours and on each push, then deploys to Pages. It commits nothing. If the API read fails, the committed snapshot is published.

## 03 · Liquidation bounty map

Same snapshot as 02. For each coin, each stored liquidation price is placed in a 2.5% band of signed distance from the live mark, from −50% to +50%; the cell holds the notional at mark of those positions. Longs liquidate below the mark (left), shorts above (right). Five shading steps: under $100k, $100k–1M, $1M–10M, $10M–50M, over $50M. "Nearest large clusters" picks, per coin, the band within ±15% holding the most notional if it is at least $250k.

## 04 · Copy-bot leaderboard

**Data.** 30 days (19 Oct to 17 Nov 2026 UTC) of full-market Hyperliquid fills from Hydromancer's public archive (`Hydromancer/hyperliquid-reservoir`, CC BY 4.0), prepared in the author's ShieldTX unlinkability study (repository private for now; scripts `demand_prep.py` and `demand_copy.py`). Leaders are the 1,915 wallets of the [Herd of Top Traders](https://github.com/PrafullJ0shi/herd-of-top-traders) verified tier: real, profitable traders after bot, market-maker and hedger screens. 1,410 of them opened positions in the window.

**Rule, fixed before results.** A leader entry is a cohort wallet opening a perp position from flat (coin, side, first-fill time). A follower match is another wallet opening the same coin and side from flat 0 < lag ≤ 60 s later. A pair is a copier pair when the follower matched at least 10 leader entries and those after-matches are at least 3 × both the count with the follower 60 s *before* and the count with the leader's times shifted +1 h.

**Placebo.** The same rule run backwards (follower before leader). It finds 892 pairs against 1,673. Pair-level detection is therefore noisy, and a single row is a candidate, not a finding. The aggregate result holds: 4.3% of studied traders (95% CI 2.6% to 6.0%) have more copiers than the placebo predicts, and the excess is near zero for accounts under $10k and 7% to 9% for accounts above it (pair rule, from the study's `demand/results.json`).

**Board.** `glasshouse/build_copiers.py` takes, for each copier-pair leader entry, the follower's first matching entry, and reports per follower the median, 25th and 75th percentile reaction and the share under one second, over followers with at least 20 matched entries (574 wallets). Ids are the first 8 hex of SHA-256 of the address. Sub-second medians are one to three blocks; they are more likely bots trading the same signal or block than readers of a fill.

## What this cannot show

- Orders, cancels and anything off-chain. Only fills and positions.
- Copying through sub-accounts or many small wallets that each stay under the 10-entry rule.
- Whether a large account is hedged elsewhere. Some cohort accounts are market makers or funds.
- Intent. A wallet trading the same side seconds later may be reacting to the same news.
