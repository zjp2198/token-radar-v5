// Token launch radar: value model.
//
// The model answers one question: if a protocol that records no token issued
// one tomorrow and its record stayed as it is, what would that token be worth,
// and how likely is it to appear at all?
//
//   implied = TVL x category median mcap/TVL multiple x token odds x growth
//
// Every parameter is estimated from the sealed snapshot itself at run time,
// never from a hardcoded list of names:
//  - a protocol "records a token" when DefiLlama carries a gecko_id or a
//    symbol for it (the snapshot's own rule; mcap alone is not the test,
//    because most recorded tokens carry no market-cap figure);
//  - the multiple is the median mcap/TVL of the protocols in the same
//    category that already trade (mcap > 0), with p25/p75 as the interval;
//  - the token odds are P(records a token | category, age bucket), read off
//    the whole 758-protocol universe, with a hierarchical fallback for
//    sparse cells (cell -> category -> whole universe);
//  - the growth factor is a small tilt only: 1 + 0.1 * clamp(change_7d, -30%,
//    +30%), at most +/-3%. Seven-day growth did not survive the held-out
//    tests as a predictor of either the multiple or the odds, so it is kept
//    as a tie-breaker, never a driver.
// TVL, chain count and growth were all tested as odds inputs and failed the
// two held-out tests, so none of them enters the odds.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export type AgeBucket = '0-1' | '1-2' | '2-3' | '3-4' | '4+' | 'unknown';

export interface MultipleStats {
  median: number;
  p25: number;
  p75: number;
  n: number;
}

export interface Reference {
  asOf: string;
  floorUsd: number;
  globalMultiple: MultipleStats;
  categoryMultiple: Map<string, MultipleStats>;
  overallOdds: number;
  categoryOdds: Map<string, number>;
  ageOdds: Map<AgeBucket, number>;
  oddsCell: Map<string, Map<AgeBucket, { rate: number; n: number }>>;
  tradedCount: number;
  preTokenCount: number;
  protocolCount: number;
}

export interface ScoredRow {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_years: number | null;
  age_bucket: AgeBucket;
  token_odds: number;
  multiple: number;
  multiple_low: number;
  multiple_high: number;
  growth_factor: number;
  is_watchlist: boolean;
  farm_steps: string[];
  farm_cost_usd: number;
  farm_hours: number;
}

export function hasToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

export function ageYears(listedAt: string | null, asOf: string): number | null {
  if (!listedAt) return null;
  const start = new Date(listedAt + 'T00:00:00Z').getTime();
  const end = new Date(asOf + 'T00:00:00Z').getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return (end - start) / (365.25 * 24 * 3600 * 1000);
}

export function ageBucket(age: number | null): AgeBucket {
  if (age === null) return 'unknown';
  if (age < 1) return '0-1';
  if (age < 2) return '1-2';
  if (age < 3) return '2-3';
  if (age < 4) return '3-4';
  return '4+';
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  const idx = Math.min(n - 1, Math.max(0, Math.floor(q * n)));
  return s[idx];
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function computeReference(snapshot: Snapshot): Reference {
  const protocols = snapshot.protocols;
  const watchlist = new Set(snapshot.watchlist);

  // Traded comps: a recorded token with a positive market cap and TVL.
  const traded = protocols.filter(
    (p) => hasToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const allMultiples = traded.map((p) => (p.mcap_usd as number) / p.tvl_usd);
  const globalMultiple: MultipleStats = {
    median: median(allMultiples),
    p25: quantile(allMultiples, 0.25),
    p75: quantile(allMultiples, 0.75),
    n: allMultiples.length,
  };

  // Per-category multiple from the same traded set. A category with fewer
  // than 3 traded comps falls back to the global multiple (and its quartiles).
  const byCategory = new Map<string, number[]>();
  for (const p of traded) {
    const c = p.category ?? 'Unknown';
    const arr = byCategory.get(c) ?? [];
    arr.push((p.mcap_usd as number) / p.tvl_usd);
    byCategory.set(c, arr);
  }
  const categoryMultiple = new Map<string, MultipleStats>();
  for (const [c, vals] of byCategory) {
    if (vals.length >= 3) {
      categoryMultiple.set(c, {
        median: median(vals),
        p25: quantile(vals, 0.25),
        p75: quantile(vals, 0.75),
        n: vals.length,
      });
    }
  }

  // Token odds over the whole universe, by category x age bucket.
  const cellCounts = new Map<string, Map<AgeBucket, { k: number; n: number }>>();
  const catCounts = new Map<string, { k: number; n: number }>();
  const ageCounts = new Map<AgeBucket, { k: number; n: number }>();
  let totalK = 0;
  for (const p of protocols) {
    const c = p.category ?? 'Unknown';
    const b = ageBucket(ageYears(p.listed_at, snapshot.as_of));
    const t = hasToken(p) ? 1 : 0;
    totalK += t;
    let row = cellCounts.get(c);
    if (!row) {
      row = new Map();
      cellCounts.set(c, row);
    }
    const cell = row.get(b) ?? { k: 0, n: 0 };
    cell.k += t;
    cell.n += 1;
    row.set(b, cell);
    const cc = catCounts.get(c) ?? { k: 0, n: 0 };
    cc.k += t;
    cc.n += 1;
    catCounts.set(c, cc);
    const ac = ageCounts.get(b) ?? { k: 0, n: 0 };
    ac.k += t;
    ac.n += 1;
    ageCounts.set(b, ac);
  }
  const overallOdds = protocols.length > 0 ? totalK / protocols.length : 0;
  const categoryOdds = new Map<string, number>();
  for (const [c, cc] of catCounts) categoryOdds.set(c, cc.n > 0 ? cc.k / cc.n : overallOdds);
  const ageOdds = new Map<AgeBucket, number>();
  for (const [b, ac] of ageCounts) ageOdds.set(b, ac.n > 0 ? ac.k / ac.n : overallOdds);
  const oddsCell = new Map<string, Map<AgeBucket, { rate: number; n: number }>>();
  for (const [c, row] of cellCounts) {
    const out = new Map<AgeBucket, { rate: number; n: number }>();
    for (const [b, cell] of row) {
      out.set(b, { rate: cell.n > 0 ? cell.k / cell.n : overallOdds, n: cell.n });
    }
    oddsCell.set(c, out);
  }

  const preTokenCount = protocols.filter((p) => !hasToken(p)).length;
  return {
    asOf: snapshot.as_of,
    floorUsd: snapshot.floor_usd,
    globalMultiple,
    categoryMultiple,
    overallOdds,
    categoryOdds,
    ageOdds,
    oddsCell,
    tradedCount: traded.length,
    preTokenCount,
    protocolCount: protocols.length,
  };
}

export function tokenOddsFor(category: string, bucket: AgeBucket, ref: Reference): number {
  const row = ref.oddsCell.get(category);
  if (row) {
    const cell = row.get(bucket);
    if (cell && cell.n >= 8) return cell.rate;
  }
  const cat = ref.categoryOdds.get(category);
  if (cat !== undefined) return cat;
  return ref.overallOdds;
}

export function multipleFor(category: string, ref: Reference): MultipleStats {
  return ref.categoryMultiple.get(category) ?? ref.globalMultiple;
}

export function growthFactor(change7d: number | null): number {
  if (change7d === null || !Number.isFinite(change7d)) return 1;
  // change_7d is in per cent; the tilt is 10% of the move, capped at +/-3%.
  return 1 + 0.1 * clamp(change7d / 100, -0.3, 0.3);
}

export interface Scored {
  implied: number;
  low: number;
  high: number;
  odds: number;
  multiple: MultipleStats;
  growth: number;
  bucket: AgeBucket;
  age: number | null;
}

export function scoreProtocol(p: SnapshotProtocol, ref: Reference): Scored {
  const bucket = ageBucket(ageYears(p.listed_at, ref.asOf));
  const age = ageYears(p.listed_at, ref.asOf);
  const odds = tokenOddsFor(p.category ?? 'Unknown', bucket, ref);
  const multiple = multipleFor(p.category ?? 'Unknown', ref);
  const growth = growthFactor(p.change_7d);
  const tvl = Math.max(0, p.tvl_usd);
  const raw = tvl * multiple.median * odds * growth;
  const rawLow = tvl * multiple.p25 * odds * growth;
  const rawHigh = tvl * multiple.p75 * odds * growth;
  const cap = 99999999999999;
  const implied = Math.min(cap, Math.max(1, Math.round(raw)));
  const low = Math.min(cap, Math.max(1, Math.round(rawLow)));
  const high = Math.min(cap, Math.max(low, Math.round(rawHigh)));
  return { implied, low, high, odds, multiple, growth, bucket, age };
}
