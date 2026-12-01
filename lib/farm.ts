// Farm plans: concrete steps to farm a pre-token protocol, with what each
// step costs and how long it takes. Steps are generated from the protocol's
// own category and chains, never from a hardcoded list of names, so the same
// code writes a plan for a protocol that does not exist yet.
//
// Cost and time are estimates for a single active wallet, stated as such on
// the dashboard. Gas is priced per chain from a small table (a rough
// 2026-11 guide, not a live quote); the steps say "about" everywhere so a
// reader knows they are estimates, and the totals are the sum of the steps.

import type { SnapshotProtocol } from './model.ts';

// Approximate gas per ordinary transaction, USD. A rough guide, not a quote.
const GAS_USD: Record<string, number> = {
  Ethereum: 4.0,
  Arbitrum: 0.25,
  Optimism: 0.15,
  Base: 0.1,
  Solana: 0.02,
  Binance: 0.1,
  Polygon: 0.05,
  Avalanche: 0.3,
  'Hyperliquid L1': 0.05,
  Linea: 0.1,
  zkSync: 0.15,
  Scroll: 0.1,
  Blast: 0.1,
  Mode: 0.05,
  Sei: 0.02,
  Sui: 0.02,
  Aptos: 0.02,
  Tron: 0.5,
  Bitcoin: 2.0,
};

const NATIVE: Record<string, string> = {
  Ethereum: 'ETH',
  Arbitrum: 'ETH',
  Optimism: 'ETH',
  Base: 'ETH',
  Solana: 'SOL',
  Binance: 'BNB',
  Polygon: 'MATIC',
  Avalanche: 'AVAX',
  'Hyperliquid L1': 'HYPE',
  Linea: 'ETH',
  zkSync: 'ETH',
  Scroll: 'ETH',
  Blast: 'ETH',
  Sei: 'SEI',
  Sui: 'SUI',
  Aptos: 'APT',
  Tron: 'TRX',
  Bitcoin: 'BTC',
};

function gasFor(chain: string): number {
  return GAS_USD[chain] ?? 0.5;
}

function nativeFor(chain: string): string {
  return NATIVE[chain] ?? 'the chain gas token';
}

function primaryChain(p: SnapshotProtocol): string {
  if (p.chains.length === 0) return 'Ethereum';
  // Prefer the cheapest well-trodden chain the protocol runs on, so the
  // plan starts where farming is cheapest; fall back to its first chain.
  const cheap = ['Base', 'Arbitrum', 'Optimism', 'Solana', 'Polygon', 'Binance'];
  for (const c of cheap) {
    if (p.chains.includes(c)) return c;
  }
  return p.chains[0];
}

function usd(n: number): string {
  return n < 1 ? `$${n.toFixed(2)}` : `$${n.toFixed(0)}`;
}

// The core action, by category. Each returns one step: what to do, what it
// costs, how long it takes. A category with no specific template falls back
// to the generic interaction below.
function coreAction(p: SnapshotProtocol, chain: string, gas: number): string {
  const name = p.name;
  const cat = p.category ?? 'Unknown';
  switch (cat) {
    case 'Dexs':
      return (
        `Swap a small amount and add liquidity to one ${name} pool on ${chain} ` +
        `(about ${usd(gas)} in gas per transaction, 10 minutes); keep the position ` +
        `open for weeks rather than minutes, and route one real swap a week through it.`
      );
    case 'Lending':
      return (
        `Supply a modest amount of collateral on ${name} on ${chain} and borrow a ` +
        `small sum against it (about ${usd(gas)} in gas per transaction, 10 minutes); ` +
        `keep loan-to-value under 50% so a price dip cannot liquidate you.`
      );
    case 'Liquid Staking':
    case 'Liquid Restaking':
    case 'Restaking':
    case 'Restaked BTC':
      return (
        `Stake a small amount through ${name} on ${chain} and hold the receipt token ` +
        `(about ${usd(gas)} in gas, 5 minutes); use the receipt in one more protocol ` +
        `instead of letting it sit idle in your wallet.`
      );
    case 'Bridge':
    case 'Canonical Bridge':
    case 'Cross Chain Bridge':
      return (
        `Bridge a small amount through ${name} to ${chain} and back once (about ` +
        `${usd(gas * 2)} in gas for the round trip, 20 minutes including the wait); ` +
        `bridging both directions is what the activity record usually counts.`
      );
    case 'Yield':
    case 'Yield Aggregator':
    case 'Leveraged Farming':
    case 'Farm':
      return (
        `Deposit into one ${name} vault on ${chain} and leave it earning for at least ` +
        `two weeks (about ${usd(gas)} in gas to enter, 5 minutes); harvest or compound ` +
        `once a week so the record shows repeated use, not a single deposit.`
      );
    case 'RWA':
      return (
        `Complete ${name}'s onboarding on ${chain} and hold a small position in one ` +
        `tokenised asset (about ${usd(gas)} in gas plus any onboarding checks, 30 minutes); ` +
        `keep the position through a full interest period rather than flipping it.`
      );
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
      return (
        `Deposit into one ${name} vault on ${chain} (about ${usd(gas)} in gas, 10 minutes) ` +
        `and read its curator report before you do; allocate an amount you are willing ` +
        `to leave untouched for a month, since curator vaults reward patience.`
      );
    case 'Derivatives':
    case 'Basis Trading':
    case 'Options':
    case 'Options Vault':
      return (
        `Open a small, fully collateralised position on ${name} on ${chain} (about ` +
        `${usd(gas)} in gas, 10 minutes); size it so a full loss stings but does not ` +
        `hurt, and close it yourself rather than waiting for liquidation.`
      );
    case 'CDP':
    case 'CDP Manager':
      return (
        `Mint a small amount against collateral in ${name}'s vault on ${chain} (about ` +
        `${usd(gas)} in gas, 10 minutes); keep the collateral ratio comfortably above ` +
        `the minimum and repay a little each week to show ongoing use.`
      );
    case 'Perpetuals':
      return (
        `Place one small perpetual trade on ${name} on ${chain} with low leverage ` +
        `(about ${usd(gas)} in gas, 5 minutes); close it within the week and do not ` +
        `leave a leveraged position open unattended.`
      );
    default:
      return (
        `Use ${name}'s main feature on ${chain} once with a small amount (about ` +
        `${usd(gas)} in gas, 10 minutes); a real transaction through the product is ` +
        `worth more than ten wallet connections with nothing behind them.`
      );
  }
}

export interface FarmPlan {
  steps: string[];
  costUsd: number;
  hours: number;
}

export function farmPlan(p: SnapshotProtocol): FarmPlan {
  const chain = primaryChain(p);
  const gas = gasFor(chain);
  const native = nativeFor(chain);
  const name = p.name;
  const steps: string[] = [];

  // 1. Get funds onto the chain.
  steps.push(
    `Move funds to ${chain} through the official bridge or a trusted aggregator ` +
      `(about ${usd(gas * 2)} in gas for the round trip, 10 to 20 minutes); keep a ` +
      `little ${native} aside for fees so a later step never strands you.`,
  );

  // 2. The core interaction, specific to the category.
  steps.push(coreAction(p, chain, gas));

  // 3. Repeat on a schedule.
  steps.push(
    `Repeat the core action weekly, varying the day and the amount (about ${usd(gas)} ` +
      `per visit, 10 minutes a week); airdrops usually reward sustained use over a ` +
      `single large deposit, so four small weeks beat one big day.`,
  );

  // 4. Confirm the activity is counted.
  steps.push(
    `Check ${name}'s points, quests or dashboard page and confirm your wallet's ` +
      `activity is recorded (free, 5 minutes); if nothing shows after a week, ` +
      `reconnect the wallet and redo one transaction before assuming it counted.`,
  );

  // 5. A second chain or feature, when the protocol runs on more than one.
  if (p.chains.length > 1) {
    const second = p.chains.find((c) => c !== chain) ?? p.chains[0];
    const gas2 = gasFor(second);
    steps.push(
      `Do one more interaction on ${second} as well (about ${usd(gas2)} in gas, ` +
        `10 minutes); protocols that run on several chains often count activity per ` +
        `chain, and a second chain costs little once the first is set up.`,
    );
  } else {
    steps.push(
      `Try one more feature of ${name} beyond the first — a second pool, vault or ` +
        `market (about ${usd(gas)} in gas, 10 minutes); breadth of use is a separate ` +
        `signal from depth, and it costs one more transaction.`,
    );
  }

  // 6. Exit discipline.
  steps.push(
    `Set a calendar reminder for the token announcement and be ready to claim inside ` +
      `its window (claiming usually costs about ${usd(gas)} in gas); never sign a ` +
      `claim link from a DM or a search ad — only the protocol's own site or account.`,
  );

  // Totals: gas for the funded steps plus a weekly run rate, and time.
  const txCount = p.chains.length > 1 ? 6 : 5;
  const costUsd = Math.round((gas * 2 + gas * (txCount - 1) + gas * 4) * 100) / 100;
  const hours = Math.round((0.5 + txCount * 0.2 + 4 * 0.2) * 10) / 10;
  return { steps, costUsd, hours };
}
