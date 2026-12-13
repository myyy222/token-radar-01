# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/myyy222/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/myyy222/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**Token Radar** ranks pre-token DeFi protocols by implied token-launch value, computed only from the sealed DefiLlama snapshot. The board is the 40-protocol watchlist plus every other protocol that records no token and is not an exchange, a versioned pool, or a wrapped/staked derivative category (liquid staking, bridges, restaking) — 198 rows, nothing hand-picked.

Model `radar-4`: `implied = round(TVL^0.9 × 1e6^0.1 × M_cat × G × A × B)`, where `M_cat` is the geometric mean mcap/TVL of live-token protocols in the same category, shrunk toward the global geometric mean in log space (weight `n/(n+4)`). Leave-one-out backtesting on the snapshot's 128 live protocols shows it beats the median-shrinkage (radar-3) and hard-cutoff (radar-2) rules on median/mean log error, within-3x rate, Spearman correlation and AUC; the dashboard publishes the validation table, computed at build time.

The dashboard is fully offline (no network requests): ranked board with rank-vs-TVL badges, filters, a compare tray (up to 3 protocols side by side), a scenario planner that re-ranks live under reader-chosen weights, per-protocol detail with five-factor breakdown, bear/bull value band and a 7-step farm plan.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
node check-local.mjs out <snapshot.json>   # local replica of the 7 gates
```

Node 22+, standard library only. Output: `board.json`, `data.js`, `dashboard/`, `screenshots/`, `dossier.json`.

## Layout

- `lib/model.ts` — radar-4 model, board builder, farm plans, validation
- `main.ts` — entry point: snapshot in, `/output` out
- `dashboard/` — offline dashboard (`index.html`, `app.css`, `app.js`)
- `screenshots/` — board, detail and filtered views at 1440×900
- `vendor/makefun-board.ts` — vendored dossier builder, unmodified
- `PLAN.md` — design plan and gate analysis
