# Glasshouse · design notes

Written before any page code. Every page and image in this repo follows it.

## What the site is

Glasshouse is an independent research tool that shows how much of a Hyperliquid trader's activity anyone can read from the public API. It is a measuring instrument, so it should look like a lab notebook or a printed research note, not a trading app. Numbers are the content. Decoration is not.

It is not an Avail or ShieldTX product and must never look like one: no Avail or ShieldTX logo, colours or type. A small footer line says it is independent and that ShieldTX is one way to trade without this exposure.

## Type

Two families, both from Google Fonts, both open licence:

| Role | Family | Why |
|---|---|---|
| Text, headings | **Newsreader** (opsz axis) | A reading serif. Makes the page read like a paper, not a dashboard. |
| Figures, addresses, code, labels | **IBM Plex Mono** | Tabular digits line up in tables; addresses stay legible. |

No Inter, Roboto or Space Grotesk. No third family.

Fixed type scale (px, line height in brackets):

| Token | Size | Use |
|---|---|---|
| `--t-xs` | 12 (16) | footnotes, axis labels, table meta |
| `--t-sm` | 14 (20) | tables, captions, form labels |
| `--t-md` | 17 (26) | body text |
| `--t-lg` | 22 (28) | section titles |
| `--t-xl` | 34 (38) | page title, tool numbers |
| `--t-2xl` | 56 (58) | the one headline figure per tool |

## Colour

One accent. Everything else is ink on paper.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--paper` | `#F4F1EA` | `#141311` | background |
| `--ink` | `#1A1814` | `#ECE7DC` | text |
| `--muted` | `#6A645A` | `#9C958A` | secondary text |
| `--rule` | `#D6CFC2` | `#34302A` | hairlines, table rules |
| `--accent` | `#C8361B` | `#F0643F` | the exposure colour: live numbers, liquidation cells, the score bar |

The accent means "visible to anyone". It is used for data, never for decoration. The heatmap uses the accent at stepped opacities (5 steps), which is a scale, not a gradient. No gradients, glows, shadows, blur, emoji or icon sets. Longs and shorts are told apart by position (left of the mark / right of the mark) and labels, not by red/green.

## Space

4 px base. Scale: 4, 8, 12, 16, 24, 32, 48, 72. Content column 1080 px max, text measure 68 ch. Tables and figures can use the full column.

## Layout

- A masthead: name, one-line claim, author line, snapshot time.
- Four numbered sections, one per tool, in reading order: 01 Am I being watched?, 02 Live exposure ticker, 03 Liquidation bounty map, 04 Copy-bot leaderboard.
- Each section: a short claim, the instrument, then a "Method" note in small type. No card grids. Sections are separated by a full-width hairline and a section number in the margin.
- A methods and limits block at the end, then the footer.

## Components

- **Figure row**: label (mono, xs, uppercase tracking 0.06em) over a number (mono, xl or 2xl). Rows of 3 or 4, separated by vertical hairlines, not boxes.
- **Table**: hairline rows, mono figures right-aligned, no zebra stripes.
- **Score bar**: one 8 px bar, accent fill on a rule-coloured track, with the four components listed under it.
- **Heatmap**: SVG, coins as rows, distance from mark as columns (−50% to +50% in 2.5% steps), mark at zero as an ink line.
- **Inputs**: one text field with a 1 px ink border, square corners, mono text. One button style: ink background, paper text.

## Motion

Only number updates on refresh, with no animation beyond a 150 ms opacity change on the "live" dot. Respect `prefers-reduced-motion`.

## Voice

Plain sentences. State what was measured, over what window, and what it can and cannot show. Null and weak results are shown as they are. Every figure on the page comes from the public API at load time or from a dated snapshot whose timestamp is printed next to it.

## Accessibility

Contrast at least 4.5:1 for text. Heatmap cells carry a `title` with the exact figure. All tools work with the keyboard. Works at 360 px wide.
