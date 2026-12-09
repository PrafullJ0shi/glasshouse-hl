# Data files

Everything the site loads is in `site/data/`. No file holds an address.

| File | Built by | Refreshed | Contents |
|---|---|---|---|
| `exposure.json` | `python -m glasshouse.build_exposure` | every 2 h by the Pages workflow; committed copy is the fallback | cohort rule and size, totals, per-coin mark and rounded `[size, liq price, leverage]` triples |
| `history.json` | same | appended each run, two weeks kept | `[unix time, notional $, liquidation prices, positions, accounts read]` |
| `copiers.json` | `python -m glasshouse.build_copiers --db demand.duckdb` | static snapshot (30-day window) | rule, totals, lag quantiles and histogram, every follower with at least 20 matched entries |
| `leaders.json` | same | static snapshot | per studied-trader hash: copier count, matched entries, median and fastest pair reaction; hashes of all 1,410 studied traders with entries |

## Rebuilding the copier files

The input is a ~370 MB DuckDB file built from Hydromancer's public fills by the ShieldTX unlinkability study. To rebuild it, clone that repo, follow its `demand/` instructions, then:

```powershell
python -m glasshouse.build_copiers --db ..\shieldtx-unlinkability\demand\local\demand.duckdb --out site\data
```

## Licences

Code: MIT. Hyperliquid API data: public. Hydromancer fills: CC BY 4.0, credited on the site and here.
