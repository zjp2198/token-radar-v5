# token-radar-v5

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zjp2198/token-radar-v5/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zjp2198/token-radar-v5/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar that ranks pre-token protocols by implied value and tells you how to farm each one. Implied value = TVL × category median mcap/TVL multiple × token odds (category × age) × a small growth tilt, all estimated from the sealed snapshot itself — never from a hardcoded list of names. Token odds are validated two ways (walk-forward and leave-one-out) and beat the base rate; thin categories fall back to the global median and the interval shows how wide that is.

## Run it

```sh
node main.ts
```

`main.ts` reads the snapshot at `/input/snapshot.json`, writes the ranked board to `/output/board.json`, writes the dashboard's data beside the page, copies `dashboard/` and `screenshots/` to `/output`, and writes `/output/dossier.json` with `buildDossier` from `vendor/makefun-board.ts`. Set `SNAPSHOT_PATH` and `MAKEFUN_OUTPUT_DIR` to run it anywhere else.

---

<sub>Entered on [make.fun](https://make.fun/?ref=8dpfem9v&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
