# Changelog

All notable changes. Dates are IST.

## 0.1.0 · 9 Dec 2026

First public release.

- Tool 01, "Am I being watched?": positions, liquidation prices and habits any address shows; exposure score; historical copier lookup by hash; live copy watch over the public WebSocket.
- Tool 02, live exposure ticker over the largest non-vault leaderboard accounts, re-marked every 15 s.
- Tool 03, liquidation bounty map in 2.5% bands to ±50% of the live mark, with nearest large clusters.
- Tool 04, copy-bot leaderboard from 30 days of full-market fills: 1,673 copier pairs, 7.41 s median pair reaction, with the 892-pair placebo shown beside it.
- Python pipeline (`glasshouse/`) with pytest, a two-hourly GitHub Action that refreshes the snapshot and publishes to Pages without committing.
- DESIGN.md, METHOD.md, DATA.md, roadmap.
