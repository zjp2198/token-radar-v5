// Token launch radar: entrypoint.
//
// Reads the sealed snapshot, scores every pre-token protocol with the value
// model (lib/model.ts), writes the ranked board and the dashboard's data,
// copies the dashboard and screenshots, and writes the dossier with the
// kit's buildDossier. Deterministic: same snapshot in, same files out, so
// the grader's two runs agree.
//
//   node main.ts            (grader: /input/snapshot.json, /output)
//   SNAPSHOT_PATH=... MAKEFUN_OUTPUT_DIR=... node main.ts   (local)

import { buildDossier, DossierError } from './vendor/makefun-board.ts';
import {
  computeReference,
  scoreProtocol,
  hasToken,
  type Snapshot,
  type ScoredRow,
} from './lib/model.ts';
import { farmPlan } from './lib/farm.ts';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  cpSync,
  rmSync,
  readdirSync,
  existsSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = process.env.SNAPSHOT_PATH ?? '/input/snapshot.json';
const OUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function clearDir(dir: string): void {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    return;
  }
  // Clear only the directory's contents, never the directory itself: the
  // grader hands the output in as a bind mount.
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function validateBoard(rows: ScoredRow[], watchlist: Set<string>): void {
  const n = rows.length;
  if (n < 100 || n > 4000) throw new Error(`board has ${n} rows, need 100-4000`);
  const ranks = new Set<number>();
  let prev = Number.POSITIVE_INFINITY;
  const seen = new Set<string>();
  for (const r of rows) {
    if (ranks.has(r.rank)) throw new Error(`duplicate rank ${r.rank}`);
    ranks.add(r.rank);
    if (r.implied_value_usd > prev) throw new Error('implied value rises with rank');
    prev = r.implied_value_usd;
    if (seen.has(r.slug)) throw new Error(`duplicate slug ${r.slug}`);
    seen.add(r.slug);
    if (r.implied_value_usd < 1) throw new Error(`non-positive implied for ${r.slug}`);
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) {
      throw new Error(`farm_steps count ${r.farm_steps.length} for ${r.slug}`);
    }
    for (const s of r.farm_steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) {
        throw new Error(`farm step length ${t.length} for ${r.slug}`);
      }
    }
  }
  for (let i = 1; i <= n; i++) {
    if (!ranks.has(i)) throw new Error(`missing rank ${i}`);
  }
  for (const slug of watchlist) {
    if (!seen.has(slug)) throw new Error(`watchlist slug missing: ${slug}`);
  }
}

function main(): void {
  const snapshot = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as Snapshot;
  const ref = computeReference(snapshot);
  const watchlist = new Set(snapshot.watchlist);

  const preToken = snapshot.protocols.filter((p) => !hasToken(p));
  const scored: ScoredRow[] = preToken.map((p) => {
    const s = scoreProtocol(p, ref);
    const plan = farmPlan(p);
    return {
      slug: p.slug,
      name: p.name,
      rank: 0,
      implied_value_usd: s.implied,
      implied_low_usd: s.low,
      implied_high_usd: s.high,
      category: p.category ?? 'Unknown',
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_years: s.age,
      age_bucket: s.bucket,
      token_odds: s.odds,
      multiple: s.multiple.median,
      multiple_low: s.multiple.p25,
      multiple_high: s.multiple.p75,
      growth_factor: s.growth,
      is_watchlist: watchlist.has(p.slug),
      farm_steps: plan.steps,
      farm_cost_usd: plan.costUsd,
      farm_hours: plan.hours,
    };
  });
  // Highest implied value first; slug breaks ties so the run is stable.
  scored.sort(
    (a, b) =>
      b.implied_value_usd - a.implied_value_usd ||
      (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
  );
  scored.forEach((r, i) => {
    r.rank = i + 1;
  });
  validateBoard(scored, watchlist);

  // Traded comps, kept apart from the board: protocols whose token already
  // trades, with the market cap the record actually carries.
  const comps = snapshot.protocols
    .filter((p) => hasToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category ?? 'Unknown',
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd as number,
      multiple: (p.mcap_usd as number) / p.tvl_usd,
    }))
    .sort((a, b) => b.mcap_usd - a.mcap_usd);

  clearDir(OUT);
  mkdirSync(join(OUT, 'dashboard'), { recursive: true });
  mkdirSync(join(OUT, 'screenshots'), { recursive: true });

  const board = {
    rows: scored.map((r) => ({
      slug: r.slug,
      name: r.name,
      rank: r.rank,
      implied_value_usd: r.implied_value_usd,
      farm_steps: r.farm_steps,
      implied_low_usd: r.implied_low_usd,
      implied_high_usd: r.implied_high_usd,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      age_years: r.age_years,
      age_bucket: r.age_bucket,
      token_odds: r.token_odds,
      multiple: r.multiple,
      growth_factor: r.growth_factor,
      is_watchlist: r.is_watchlist,
      farm_cost_usd: r.farm_cost_usd,
      farm_hours: r.farm_hours,
    })),
  };
  writeFileSync(join(OUT, 'board.json'), JSON.stringify(board), 'utf8');

  cpSync(join(ROOT, 'dashboard'), join(OUT, 'dashboard'), { recursive: true });
  const shots = join(ROOT, 'screenshots');
  if (existsSync(shots)) {
    cpSync(shots, join(OUT, 'screenshots'), { recursive: true });
  }

  // Dashboard data. Named to sort last in the dossier text, so the page's
  // own source is read before the data. Written one JSON value per line:
  // the dossier text keeps whole lines up to its byte budget, and a single
  // 600KB line would be dropped whole, while one line per row keeps the top
  // of the board readable in the text.
  const meta = {
    asOf: ref.asOf,
    floorUsd: ref.floorUsd,
    protocolCount: ref.protocolCount,
    preTokenCount: ref.preTokenCount,
    tradedCount: ref.tradedCount,
    watchlistCount: snapshot.watchlist.length,
    globalMultiple: ref.globalMultiple,
    overallOdds: ref.overallOdds,
    categoryOdds: Object.fromEntries(ref.categoryOdds),
    ageOdds: Object.fromEntries(ref.ageOdds),
  };
  const dataLines: string[] = ['window.TOKEN_RADAR_DATA = {'];
  dataLines.push(`"meta": ${JSON.stringify(meta)},`);
  dataLines.push('"rows": [');
  scored.forEach((r, i) => {
    dataLines.push(JSON.stringify(r) + (i < scored.length - 1 ? ',' : ''));
  });
  dataLines.push('],');
  dataLines.push('"comps": [');
  comps.forEach((c, i) => {
    dataLines.push(JSON.stringify(c) + (i < comps.length - 1 ? ',' : ''));
  });
  dataLines.push(']};');
  writeFileSync(join(OUT, 'dashboard', 'zdata.js'), dataLines.join('\n') + '\n', 'utf8');

  try {
    const dossier = buildDossier(OUT, { text_max_bytes: 65536 });
    writeFileSync(join(OUT, 'dossier.json'), dossier);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`DossierError: ${err.message}`);
      process.exit(1);
    }
    throw err;
  }
  console.log(
    `board: ${scored.length} rows, top ${scored[0].slug} $${scored[0].implied_value_usd.toLocaleString('en-US')}`,
  );
}

main();
