<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png">
  <img alt="Glasshouse: every Hyperliquid trade is public. How much of a trader can anyone read, and who reacts to it?" src="docs/banner-light.png" width="100%">
</picture>

<p align="center">
  <a href="https://prafullj0shi.github.io/glasshouse-hl/"><img alt="Live site" src="https://img.shields.io/badge/site-live-C8361B"></a>
  <a href="https://github.com/PrafullJ0shi/glasshouse-hl/actions/workflows/pages.yml"><img alt="Snapshot refresh" src="https://github.com/PrafullJ0shi/glasshouse-hl/actions/workflows/pages.yml/badge.svg"></a>
  <a href="https://github.com/PrafullJ0shi/glasshouse-hl/actions/workflows/ci.yml"><img alt="Tests" src="https://github.com/PrafullJ0shi/glasshouse-hl/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Data" src="https://img.shields.io/badge/data-public%20only-6A645A">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-6A645A"></a>
</p>

# Glasshouse: how exposed are Hyperliquid traders?

**Paste a Hyperliquid address and see what anyone can read about it: positions, entries, leverage, liquidation prices, trading habits and copy bots. Plus a live exposure ticker for the largest accounts, a liquidation bounty map and a copy-bot leaderboard.**

On Hyperliquid every position, fill and liquidation price is public by design. That is good for transparency and bad for anyone whose edge depends on not being seen. Glasshouse measures that exposure with public data only: no keys, no wallet connection, no backend. The page runs in your browser.

**Live:** https://prafullj0shi.github.io/glasshouse-hl/ · **Author:** [PrafullJ0shi](https://github.com/PrafullJ0shi)

<p align="center"><a href="https://prafullj0shi.github.io/glasshouse-hl/"><img src="docs/screenshots/watched.png" alt="Tool 01: an address's open positions, liquidation prices and exposure score as anyone can read them" width="900"></a></p>

## The four tools

| | Tool | What it shows | Data |
|---|---|---|---|
| 01 | **Am I being watched?** | For any address: open positions with entry, size, leverage and liquidation price; $ visible; habits from the last 2,000 fills; an exposure score; copiers found in the 30-day study; and a live watch that counts same-side wallets in the seconds after each new opening fill | live, in the browser |
| 02 | **Live exposure ticker** | Dollar notional and liquidation prices on view across the largest non-vault accounts, re-marked to live prices every 15 s | snapshot every 2 h + live marks |
| 03 | **Liquidation bounty map** | Per coin, where the cohort's liquidation prices sit against the live mark, in 2.5% bands to ±50% | same |
| 04 | **Copy-bot leaderboard** | Anonymised wallets that repeatedly opened the same trade seconds after screened profitable traders, ranked by median reaction time, with the placebo beside it | 30-day study snapshot |

## Numbers at first release

Snapshot of 9 Dec 2026, 20:34 IST, and the 30-day copier study (19 Oct to 17 Nov 2026 UTC). The live site shows current values.

| Measure | Value |
|---|---|
| Accounts read (leaderboard, ≥ $1M, vaults excluded) | 2,273 |
| Accounts with open positions | 622 |
| Open positions on view | 4,347 |
| Notional on view | $3.45B |
| Liquidation prices anyone can read | 2,869 |
| Copier pairs on 175 screened traders | 1,673 (placebo: 892) |
| Copier wallets | 1,056 |
| Median pair reaction | 7.41 s (middle half 2.42 to 20.26 s) |
| Studied traders with copiers beyond chance | 4.3% (95% CI 2.6% to 6.0%) |

The placebo matters: run backwards, the same rule finds 892 pairs, so single pairs are noisy. The aggregate excess is the finding. See [docs/METHOD.md](docs/METHOD.md).

<p align="center">
  <img src="docs/screenshots/map.png" alt="Tool 03: liquidation bounty map by coin" width="440">
  <img src="docs/screenshots/copiers.png" alt="Tool 04: copy-bot leaderboard" width="440">
</p>

## Install and run (Windows, macOS, Linux)

You need Python 3.10 or newer. The site itself is static and needs nothing but a browser.

**Windows (PowerShell):**

```powershell
git clone https://github.com/PrafullJ0shi/glasshouse-hl.git
cd glasshouse-hl
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest
py -m glasshouse.build_exposure --out site\data   # about 5 to 10 minutes; public API only
py -m http.server 8000 --directory site            # open http://localhost:8000
```

**macOS / Linux:**

```bash
git clone https://github.com/PrafullJ0shi/glasshouse-hl.git && cd glasshouse-hl
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt && pytest
python -m glasshouse.build_exposure --out site/data
python -m http.server 8000 --directory site
```

If PowerShell blocks the activate script, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, or call `.venv\Scripts\python.exe` directly.

## How it works

```
public leaderboard ─┐                          ┌─> site/data/exposure.json ─┐
public vault list ──┼─> glasshouse/            │   site/data/history.json   ├─> GitHub Pages ─> browser ─┬─ live marks (metaAndAssetCtxs, 15 s)
clearinghouseState ─┘   build_exposure.py ─────┘                            │                            ├─ any address (clearinghouseState, userFills)
                                                                            │                            └─ live copy watch (WebSocket trades, userFills)
Hydromancer fills ──> ShieldTX study DuckDB ──> build_copiers.py ──> copiers.json, leaders.json
```

- `glasshouse/hl.py`: public info API client with a request-weight limiter.
- `glasshouse/exposure.py`: positions to rounded, address-free aggregates; liquidation bands.
- `glasshouse/cohort.py`: the leaderboard cohort rule.
- `glasshouse/build_exposure.py`, `glasshouse/build_copiers.py`: the two builders.
- `site/`: one HTML page, one stylesheet, one ES module. Design rules in [DESIGN.md](DESIGN.md).
- `.github/workflows/pages.yml`: refresh every two hours and publish; commits nothing.

## Docs

- [docs/METHOD.md](docs/METHOD.md): every formula, rule and limit
- [docs/DATA.md](docs/DATA.md): each data file and how to rebuild it
- [docs/ROADMAP.md](docs/ROADMAP.md): what comes next
- [CHANGELOG.md](CHANGELOG.md)
- [DESIGN.md](DESIGN.md)

## Builds on

- [Herd of Top Traders](https://github.com/PrafullJ0shi/herd-of-top-traders): the screened 1,915-wallet verified tier used as leaders in tool 04.
- The author's ShieldTX unlinkability study (repository private for now): the copier-pair detection and its placebo, whose scripts produced the DuckDB input for tool 04.
- [Copy-Lag Lab](https://github.com/PrafullJ0shi/copy-lag-lab): how much a copier loses by lagging.
- [Hydromancer/hyperliquid-reservoir](https://huggingface.co/datasets/Hydromancer/hyperliquid-reservoir): public full-market fills (CC BY 4.0).

## Independence

Glasshouse is an independent research tool by [PrafullJ0shi](https://github.com/PrafullJ0shi). It is not affiliated with, endorsed by or built for Avail or ShieldTX. The exposure it measures is how Hyperliquid works by design; [ShieldTX](https://www.shieldtx.xyz/) is one way to trade Hyperliquid perps without it. Nothing here is investment advice. No address is published by this repo or the site's data files.

## Licence

MIT. Data credits above.
