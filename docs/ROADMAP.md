# Roadmap

Done in 0.1.0: the four tools, a two-hourly snapshot on GitHub Actions, the method page.

Next, in rough order:

1. **Rolling copier refresh.** Rebuild tool 04 weekly from the newest Hydromancer partitions in the Action, so the leaderboard is no older than a week.
2. **Historical copy pressure for any address.** Query the public fill archive in the browser (DuckDB-WASM over the Hugging Face parquet files) for one address's last 7 days, so tool 01 gives a measured estimate for addresses outside the studied cohort.
3. **Copier-adjusted cost.** Combine the post-entry drift from the study with an address's own fill sizes to estimate dollars a month given away, with a confidence interval.
4. **Heatmap detail.** Click a coin to see its liquidation ladder by price level with the live order book (`l2Book`) next to it.
5. **Exposure over time.** Chart the cohort's visible notional and near-mark liquidations from `history.json` once a few weeks have accumulated.
6. **"Privacy Wrapped".** A shareable yearly card per address: fills, coins, busiest hours, copiers.
7. **Embeds.** A small script tag that renders the ticker number on any page.
