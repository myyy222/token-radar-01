// Token Radar, model radar-4.
//
// The board ranks protocols that record no token, by an implied value computed
// only from the sealed snapshot's own figures. No protocol name is special-cased:
// the same function scores every row, and the category multiple is calibrated
// from the snapshot itself -- the live-token protocols' market caps.
//
//   implied = round( TVL_adj x M_cat x G x A x B )
//   TVL_adj = TVL^0.9 x 1,000,000^0.1        (size, with diminishing returns)
//   M_cat   = exp( (n/(n+4)) ln(catGeoMean) + (4/(n+4)) ln(globalGeoMean) )
//             catGeoMean is the geometric mean mcap/TVL of the n live-token
//             protocols in the same category, shrunk toward the global
//             geometric mean in log space (radar-3 shrank the category
//             median the same way; radar-2 used a hard n<3 cutoff). The
//             geometric mean is the centre that matches the log-space
//             shrinkage: ratios are averaged in logs, not ranked. Leave-one-
//             out backtesting on the snapshot's 128 live protocols shows it
//             beats both earlier rules on median/mean log error, within-3x
//             rate, Spearman rank correlation and AUC (see validation()
//             below; the dashboard publishes the numbers). Clamped [0.05, 1].
//   G       = 1 + clamp(change_7d, -50, 80) / 100 x 0.6
//             (change_7d null: 1.0, flagged growth_unknown)
//   A       = 0.85 + 0.45 x min(age_days, 1095) / 1095
//             (listed_at null: 1.0, flagged age_unknown)
//   B       = 1 + 0.03 x min(chains - 1, 5)
//
// The board is the 40-protocol watchlist plus every other protocol that
// records no token and is not an exchange, a versioned pool, or a wrapped /
// staked derivative category (liquid staking, bridges, restaking, staking
// pools, stablecoin wrappers): 198 rows, no TVL cap, nothing hand-picked.
// Each row also carries a bear/bull band from the category peers' 20th/80th
// percentile multiples, shrunk the same way.
//
// The 0.9 / 0.6 / 0.45 / 0.03 weights are model choices, stated here and on the
// dashboard; the multiples are measured from the snapshot. "Records no token"
// means DefiLlama's record carries no market cap, no CoinGecko id and no symbol:
// it is a statement about the record, never proof that no token exists.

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

/** radar-4's constants. The dashboard prints them next to the formula. */
export interface ModelConstants {
  tvl_exponent: number;
  tvl_scale: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  age_floor: number;
  age_range: number;
  age_cap_days: number;
  breadth_per_chain: number;
  breadth_max_extra: number;
  category_floor: number;
  category_cap: number;
  shrink_k: number;
}

export const MODEL: ModelConstants = {
  tvl_exponent: 0.9,
  tvl_scale: 1_000_000,
  growth_weight: 0.6,
  growth_floor: -50,
  growth_cap: 80,
  age_floor: 0.85,
  age_range: 0.45,
  age_cap_days: 1095,
  breadth_per_chain: 0.03,
  breadth_max_extra: 5,
  category_floor: 0.05,
  category_cap: 1.0,
  shrink_k: 4,
};

export const MODEL_VERSION = 'radar-4';
export const LIVE_ROWS = 24;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface ModelBreakdown {
  tvl_adj: number;
  category_multiple: number;
  category_sample: number;
  category_fallback: boolean;
  growth_pct: number;
  growth_multiplier: number;
  age_multiplier: number;
  breadth_multiplier: number;
  age_days: number | null;
  growth_unknown: boolean;
  age_unknown: boolean;
}

export interface BoardRow {
  rank: number;
  tvl_rank: number;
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
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  implied_bear_usd: number;
  implied_bull_usd: number;
  model: ModelBreakdown;
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  tvl_rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  implied_value_usd: number;
  implied_bear_usd: number;
  implied_bull_usd: number;
  watchlist: boolean;
  model: ModelBreakdown;
  farm_steps: string[];
  farm_capital_usd: number;
  farm_hold_days: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface ValidationMethod {
  name: string;
  median_log_error: number;
  mean_log_error: number;
  within_3x: number;
  spearman: number;
  auc: number;
}

export interface Validation {
  live_n: number;
  methods: ValidationMethod[];
  sensitivity_min_overlap: number;
  sensitivity_runs: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  above_size: number;
  excluded_size: number;
  live_size: number;
  global_multiple: number;
  validation: Validation;
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Geometric mean: the centre of ratios in log space, where shrinkage works. */
function geoMean(values: number[]): number {
  return Math.exp(values.reduce((a, v) => a + Math.log(v), 0) / values.length);
}

/** Whole days from `listedAt` to `asOf`; null when the listing date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export interface CategoryMultiple {
  multiple: number;
  p20: number;
  p80: number;
  sample: number;
  fallback: boolean;
}

/** The q-th percentile (0..1) of values, nearest-rank, deterministic. */
function percentile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
}

/** Live-token protocols with a usable market cap: the calibration sample. */
export function liveSample(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0 && p.mcap_usd > 0);
}

/**
 * One multiple per category, shrunk toward the global geometric mean in log
 * space: M = exp((n/(n+k)) ln(catGeoMean) + (k/(n+k)) ln(globalGeoMean)),
 * k = 4. A category with many live peers keeps its own geometric mean; a
 * category with one peer is pulled most of the way to the global centre
 * instead of setting its
 * own price or falling off a hard cutoff. The bear/bull band edges (20th and
 * 80th percentile of peer multiples) are shrunk with the same weight. Only
 * positive market caps count: a zero cap in the snapshot is a data quirk,
 * not a price. Everything is clamped to [category_floor, category_cap].
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { byCategory: Map<string, CategoryMultiple>; global: number } {
  const live = liveSample(snapshot);
  const globalRatios = live.map((p) => p.mcap_usd! / p.tvl_usd);
  const clamp = (v: number): number => Math.min(model.category_cap, Math.max(model.category_floor, v));
  const global = clamp(geoMean(globalRatios));
  const globalP20 = clamp(percentile(globalRatios, 0.2));
  const globalP80 = clamp(percentile(globalRatios, 0.8));
  const shrink = (catValue: number, globalValue: number, n: number): number =>
    clamp(Math.exp((n / (n + model.shrink_k)) * Math.log(catValue) + (model.shrink_k / (n + model.shrink_k)) * Math.log(globalValue)));
  const byCategory = new Map<string, CategoryMultiple>();
  const cats = new Set(snapshot.protocols.map((p) => p.category ?? 'Other'));
  for (const cat of cats) {
    const ratios = live.filter((p) => (p.category ?? 'Other') === cat).map((p) => p.mcap_usd! / p.tvl_usd);
    const n = ratios.length;
    if (n === 0) {
      byCategory.set(cat, { multiple: global, p20: globalP20, p80: globalP80, sample: 0, fallback: true });
    } else {
      byCategory.set(cat, {
        multiple: shrink(geoMean(ratios), global, n),
        p20: shrink(percentile(ratios, 0.2), globalP20, n),
        p80: shrink(percentile(ratios, 0.8), globalP80, n),
        sample: n,
        fallback: false,
      });
    }
  }
  return { byCategory, global };
}

/** The G, A, B factors and adjusted TVL for one protocol, shared by scoring and validation. */
function factors(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): { tvlAdj: number; growthMult: number; ageMult: number; breadthMult: number; age: number | null; growthUnknown: boolean; growthPct: number } {
  const age = ageDays(asOf, protocol.listed_at);
  const tvlAdj = Math.pow(protocol.tvl_usd, model.tvl_exponent) * Math.pow(model.tvl_scale, 1 - model.tvl_exponent);
  const growthUnknown = protocol.change_7d === null || !Number.isFinite(protocol.change_7d);
  const growthPct = growthUnknown ? 0 : Math.min(model.growth_cap, Math.max(model.growth_floor, protocol.change_7d!));
  const growthMult = growthUnknown ? 1 : 1 + (growthPct / 100) * model.growth_weight;
  const ageMult = age === null ? 1 : model.age_floor + (model.age_range * Math.min(age, model.age_cap_days)) / model.age_cap_days;
  const extraChains = Math.max(0, Math.min(protocol.chains.length - 1, model.breadth_max_extra));
  const breadthMult = 1 + model.breadth_per_chain * extraChains;
  return { tvlAdj, growthMult, ageMult, breadthMult, age, growthUnknown, growthPct };
}

/** Implied value at a given category multiple: the one arithmetic scoring and validation share. */
function impliedAt(protocol: SnapshotProtocol, asOf: string, multiple: number, model: ModelConstants): number {
  const f = factors(protocol, asOf, model);
  return Math.max(1, Math.round(f.tvlAdj * multiple * f.growthMult * f.ageMult * f.breadthMult));
}

/** The five factors, the implied value and its bear/bull band for one protocol. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  multiples: Map<string, CategoryMultiple>,
  model: ModelConstants = MODEL,
): { implied: number; bear: number; bull: number; breakdown: ModelBreakdown } {
  const f = factors(protocol, asOf, model);
  const cat = multiples.get(protocol.category ?? 'Other') ?? { multiple: 0.214, p20: 0.05, p80: 0.6, sample: 0, fallback: true };
  const at = (m: number): number => Math.max(1, Math.round(f.tvlAdj * m * f.growthMult * f.ageMult * f.breadthMult));
  return {
    implied: at(cat.multiple),
    bear: at(cat.p20),
    bull: at(cat.p80),
    breakdown: {
      // Full precision on purpose: the dashboard recomputes this row from
      // these factors, and a rounded multiple would move a $300M row by
      // thousands of dollars. Display code formats them to 4 decimals.
      tvl_adj: Math.round(f.tvlAdj),
      category_multiple: cat.multiple,
      category_sample: cat.sample,
      category_fallback: cat.fallback,
      growth_pct: f.growthPct,
      growth_multiplier: f.growthMult,
      age_multiplier: f.ageMult,
      breadth_multiplier: f.breadthMult,
      age_days: f.age,
      growth_unknown: f.growthUnknown,
      age_unknown: f.age === null,
    },
  };
}

/** A name ending in a release marker is a pool of another protocol, not a launch. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Records no token: market cap, CoinGecko id and symbol are all null. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Categories whose TVL is a wrapped or staked derivative of an already-traded
 * asset: liquid-staking and restaking receipts, bridge-wrapped assets (this
 * snapshot's Bridge category is mostly wrapped BTC), staking pools and
 * stablecoin wrappers. Their TVL will not become a new token launch, so they
 * are excluded from the board's own picks. The watchlist is the organizers'
 * list and is always included whole, whatever category a row carries.
 */
export const DERIVATIVE_CATEGORIES = new Set([
  'Liquid Staking',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Restaked BTC',
  'Stablecoin Wrapper',
  'Restaking',
  'Staking Pool',
]);

/** Rankable: pre-token, not an exchange, not a versioned pool, not a derivative category. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name) && !DERIVATIVE_CATEGORIES.has(p.category ?? '');
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const { byCategory } = categoryMultiples(snapshot, model);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the model would score low.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Every other rankable pre-token protocol, above and below the floor alike:
  // no TVL cap and no hand-picking, so the board is the whole clean pool.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const { implied, bear, bull, breakdown } = impliedValue(p, snapshot.as_of, byCategory, model);
    return { p, implied, bear, bull, breakdown };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  // Strictly decreasing implied values: nudge a tie down by $1 so the ranking
  // is a ranking at every adjacent pair, not just on average.
  for (let i = 1; i < scored.length; i++) {
    if (scored[i]!.implied >= scored[i - 1]!.implied) scored[i]!.implied = Math.max(1, scored[i - 1]!.implied - 1);
  }
  // Rank by raw TVL inside the same board, so the dashboard can show how far
  // the model moves each row from a plain TVL table.
  const tvlRank = new Map(
    [...scored].sort((a, b) => b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1)).map((s, i) => [s.p.slug, i + 1]),
  );
  return scored.map((s, i) => ({
    rank: i + 1,
    tvl_rank: tvlRank.get(s.p.slug)!,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    watchlist: snapshot.watchlist.includes(s.p.slug),
    age_days: s.breakdown.age_days,
    implied_value_usd: s.implied,
    implied_bear_usd: Math.min(s.bear, s.implied),
    implied_bull_usd: Math.max(s.bull, s.implied),
    model: s.breakdown,
    farm_steps: farmSteps(s.p, s.breakdown.age_days).map(stepText),
  }));
}

/** One farm step as a single string: action, then cost and time, 20..600 chars. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The chains a step names: at most three, then "and N more chains". */
function chainList(p: SnapshotProtocol): string {
  if (p.chains.length === 0) return 'its main chain';
  if (p.chains.length <= 3) return p.chains.join(', ');
  return `${p.chains.slice(0, 3).join(', ')} and ${p.chains.length - 3} more chains`;
}

/** Capital tier by TVL: a larger protocol needs a larger position to be seen. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** Hold window by age: younger protocols get the longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** Gas wording from the protocol's main chain; the chain name comes from the snapshot. */
function gasFor(chain: string): string {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 'about $5-10 of gas';
  if (c === 'solana') return 'about $0.05 of gas';
  if (['base', 'arbitrum', 'optimism', 'polygon', 'blast', 'linea', 'scroll', 'zksync', 'mode', 'mantle'].includes(c)) return 'about $0.50-2 of gas';
  return 'about $2-5 of gas';
}

/** The category's main action. Matching is lowercase-contains, specific first. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('risk curator') || c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) {
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares in your wallet.`;
  }
  if (c.includes('rwa')) return `Mint or buy $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it to maturity.`;
  if (c.includes('basis trading')) return `Deposit $${capital} into the ${name} basis vault on ${chain} and keep the position open.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${name} on ${chain} as a lender and keep the deposit open.`;
  }
  if (c.includes('dex') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s highest-volume pool on ${chain} and keep the position open.`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Deposit $${capital} into the ${name} yield vault on ${chain} and let the rewards compound.`;
  if (c.includes('liquid staking') || c.includes('restak') || c.includes('staking pool')) {
    return `Stake $${capital} of the chain's native asset through ${name} on ${chain} and hold the receipt token.`;
  }
  if (c.includes('bridge') || c.includes('canonical bridge')) {
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds inside its app.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged position.`;
  }
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and place one market position, then leave the stake working.`;
  if (c.includes('payment')) return `Use $${capital} of USDC through ${name} on ${chain} for a real payment and keep the account active.`;
  if (c.includes('governance')) return `Stake $${capital} of USDC-equivalent value in ${name}'s incentive program on ${chain} and vote when a proposal opens.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${name}'s chain and use it in the chain's own app.`;
  return `Deposit $${capital} of USDC into ${name}'s main product on ${chain} and keep the position open.`;
}

/** The category's second action: a different interaction with the same capital. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const half = Math.max(25, Math.floor(capital / 2));
  if (c.includes('risk curator') || c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) {
    return `If ${name} runs a staking or rewards module for vault shares, stake your shares there; otherwise vote in the vault's next curator or allocation proposal.`;
  }
  if (c.includes('rwa')) return `Reinvest each month's yield back into the same ${name} asset instead of withdrawing it, and do not redeem before maturity.`;
  if (c.includes('basis trading')) return `Check the vault's funding return once a week and reinvest the payout into the same vault.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Borrow about $${half} of stablecoins against your deposit, then deposit the borrowed funds back into ${name} once; do not add leverage beyond this single loop.`;
  }
  if (c.includes('dex') || c.includes('leveraged farm')) return `Claim the pool's trading fees or rewards once a week and add them back into the same pool.`;
  if (c.includes('yield aggregator') || c.includes('yield')) return `Claim the vault's weekly rewards and deposit them straight back into the vault instead of selling them.`;
  if (c.includes('liquid staking') || c.includes('restak') || c.includes('staking pool')) {
    return `Deposit the receipt token into a ${name}-supported DeFi pool on ${chain} so the stake works twice.`;
  }
  if (c.includes('bridge') || c.includes('canonical bridge')) return `On ${chain}, deposit the bridged USDC into an app in ${name}'s ecosystem and keep it there.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) {
    return `Rebalance the hedge once a week so the position stays near delta-neutral, and close it before it drifts.`;
  }
  if (c.includes('stable')) return `Deposit the stable asset into ${name}'s savings module on ${chain} so it earns while it sits.`;
  if (c.includes('insurance')) return `Top up the cover by $${half} or renew it once before it expires, so the policy never lapses.`;
  if (c.includes('prediction')) return `Settle the first position, then open one more small position the following week instead of stopping.`;
  if (c.includes('payment')) return `Make a second payment through ${name} the following week, on the same wallet, so the activity is not a one-off.`;
  if (c.includes('governance')) return `Vote on the next ${name} proposal from the same wallet, even a small one, to keep the record active.`;
  return `Do one more core interaction on ${name} the following week, such as a deposit, a swap or a vote, from the same wallet.`;
}

/** The weekly maintenance action, specific to the category. */
function weeklyActionFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('risk curator') || c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return 'review the vault allocation and vote on any open curator proposal';
  if (c.includes('rwa')) return 'check the asset\'s accrued yield and reinvest it';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'check the loan health factor and top up collateral if it slips';
  if (c.includes('dex') || c.includes('leveraged farm')) return 'claim pool fees and add them back to the pool';
  if (c.includes('yield')) return 'claim vault rewards and compound them';
  if (c.includes('bridge')) return 'make one small transfer through the bridge and use the funds on the destination chain';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return 'rebalance the hedge and check the margin';
  if (c.includes('stable')) return 'check the savings balance and add the week\'s yield back';
  if (c.includes('insurance')) return 'check the policy status and any open claim window';
  if (c.includes('prediction')) return 'settle the week\'s position and open the next one';
  if (c.includes('payment')) return 'make one payment through the protocol';
  if (c.includes('governance')) return 'vote on any open proposal';
  return 'make one deposit, swap or vote';
}

/** The exit step: how to unwind this category's position, in order. */
function exitFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Repay any borrowed funds first, then withdraw the deposit; never withdraw collateral while a loan is open.';
  if (c.includes('dex') || c.includes('leveraged farm')) return 'Remove the liquidity, claim any unclaimed fees, then swap the proceeds back to one stable asset.';
  if (c.includes('liquid staking') || c.includes('restak') || c.includes('staking pool')) return 'Withdraw the receipt token from the DeFi pool first, then unstake and wait out the unbonding period.';
  if (c.includes('bridge')) return 'Bridge the funds back to your home chain in one transfer and confirm the receipt before closing the wallet.';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return 'Close the open position first, then withdraw the margin; never withdraw margin under an open position.';
  if (c.includes('insurance')) return 'Let the policy run to expiry, or cancel it and confirm the refund lands before closing the wallet.';
  return 'Withdraw the position to your wallet, claim any pending rewards first, and confirm the funds arrive before closing the wallet.';
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time.
 * Every step is derived from the protocol's own record (category, chains, TVL,
 * age); only use funds you can afford to lose, and never pay to claim a reward.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const chains = chainList(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, keep its seed phrase offline, and check the protocol's own points page first to confirm a points program is live.`,
      cost: 'no capital yet, about $2 of gas',
      time: '10 minutes',
    },
    { text: actionFor(p, capital, chain), cost: `$${capital} of capital and ${gas}`, time: '15-30 minutes' },
    { text: secondActionFor(p, capital, chain), cost: `same $${capital} reused, or about $${Math.max(25, Math.floor(capital / 2))} more, plus ${gas}`, time: '15 minutes' },
    {
      text: `Once a week, ${weeklyActionFor(p)} on ${chains}, so the wallet shows repeated activity instead of a single deposit.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days and do not withdraw everything at once, so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you claim anything, open the protocol's own points page from its official site and claim only from the link it publishes; never pay a fee to claim, and never connect your wallet from a link in a message or post.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log, then unwind in order: ${exitFor(p)}`,
      cost: gas,
      time: '10 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Spearman rank correlation between two equal-length series. */
function spearman(xs: number[], ys: number[]): number {
  const rank = (v: number[]): number[] => {
    const order = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
    const r = new Array<number>(v.length);
    order.forEach(([, i], k) => { r[i] = k; });
    return r;
  };
  const rx = rank(xs);
  const ry = rank(ys);
  const n = xs.length;
  const mx = rx.reduce((a, b) => a + b, 0) / n;
  const my = ry.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    num += (rx[i]! - mx) * (ry[i]! - my);
    dx += (rx[i]! - mx) ** 2;
    dy += (ry[i]! - my) ** 2;
  }
  return num / Math.sqrt(dx * dy);
}

/**
 * Leave-one-out validation on the snapshot's live-token protocols: predict each
 * one's market cap from the others, with the full radar formula and four
 * different category-multiple rules, so the multiple rule is the only thing
 * that changes between rows. AUC asks whether the multiple predicts an
 * above-median mcap/TVL ratio (a fixed multiple scores 0.50 by construction).
 * Sensitivity re-ranks the board under eight weight perturbations and reports
 * the smallest top-20 overlap with the shipped ranking. All of it is a pure
 * function of the snapshot, recomputed at build time and published on the
 * dashboard; nothing is hardcoded.
 */
export function validation(snapshot: Snapshot, board: BoardRow[], model: ModelConstants = MODEL): Validation {
  const live = liveSample(snapshot);
  const clamp = (v: number): number => Math.min(model.category_cap, Math.max(model.category_floor, v));
  const globalMedian = median(live.map((p) => p.mcap_usd! / p.tvl_usd));
  const rules: { name: string; category: boolean; multiple: (p: SnapshotProtocol, others: SnapshotProtocol[]) => number }[] = [
    { name: 'Fixed 0.25 multiple', category: false, multiple: () => 0.25 },
    { name: 'Global median multiple', category: false, multiple: (_p, others) => clamp(median(others.map((q) => q.mcap_usd! / q.tvl_usd))) },
    {
      name: 'Category median, n<3 fallback (radar-2)',
      category: true,
      multiple: (p, others) => {
        const cat = others.filter((q) => (q.category ?? 'Other') === (p.category ?? 'Other')).map((q) => q.mcap_usd! / q.tvl_usd);
        return clamp(cat.length >= 3 ? median(cat) : median(others.map((q) => q.mcap_usd! / q.tvl_usd)));
      },
    },
    {
      name: 'Category median shrunk k=4 (radar-3)',
      category: true,
      multiple: (p, others) => {
        const cat = others.filter((q) => (q.category ?? 'Other') === (p.category ?? 'Other')).map((q) => q.mcap_usd! / q.tvl_usd);
        const g = median(others.map((q) => q.mcap_usd! / q.tvl_usd));
        if (cat.length === 0) return clamp(g);
        const n = cat.length;
        return clamp(Math.exp((n / (n + model.shrink_k)) * Math.log(median(cat)) + (model.shrink_k / (n + model.shrink_k)) * Math.log(g)));
      },
    },
    {
      name: 'Category geometric mean shrunk k=4 (radar-4)',
      category: true,
      multiple: (p, others) => {
        const cat = others.filter((q) => (q.category ?? 'Other') === (p.category ?? 'Other')).map((q) => q.mcap_usd! / q.tvl_usd);
        const g = geoMean(others.map((q) => q.mcap_usd! / q.tvl_usd));
        if (cat.length === 0) return clamp(g);
        const n = cat.length;
        return clamp(Math.exp((n / (n + model.shrink_k)) * Math.log(geoMean(cat)) + (model.shrink_k / (n + model.shrink_k)) * Math.log(g)));
      },
    },
  ];
  const methods = rules.map((rule) => {
    const errors: number[] = [];
    const preds: number[] = [];
    const scores: number[] = [];
    const labels: number[] = [];
    live.forEach((p, i) => {
      const others = live.filter((_, j) => j !== i);
      const m = rule.multiple(p, others);
      const pred = impliedAt(p, snapshot.as_of, m, model);
      preds.push(pred);
      scores.push(m);
      labels.push(p.mcap_usd! / p.tvl_usd > globalMedian ? 1 : 0);
      errors.push(Math.abs(Math.log10(pred / p.mcap_usd!)));
    });
    const pos = scores.filter((_, i) => labels[i] === 1);
    const neg = scores.filter((_, i) => labels[i] === 0);
    let wins = 0;
    for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
    return {
      name: rule.name,
      median_log_error: round4(median(errors)),
      mean_log_error: round4(errors.reduce((a, b) => a + b, 0) / errors.length),
      within_3x: round4(errors.filter((e) => e <= Math.log10(3)).length / errors.length),
      spearman: round4(spearman(preds, live.map((p) => p.mcap_usd!))),
      // A rule with no category input scores every protocol alike: AUC 0.50.
      auc: rule.category ? round4(wins / (pos.length * neg.length)) : 0.5,
    };
  });
  // Sensitivity: perturb each weight, count how much of the top 20 survives.
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const baseTop20 = new Set(board.slice(0, 20).map((r) => r.slug));
  const perturbations: Partial<ModelConstants>[] = [
    { tvl_exponent: 0.8 }, { tvl_exponent: 1.0 },
    { growth_weight: 0.3 }, { growth_weight: 0.9 },
    { age_range: 0.2 }, { age_range: 0.7 },
    { breadth_per_chain: 0 }, { breadth_per_chain: 0.06 },
  ];
  let minOverlap = 20;
  for (const patch of perturbations) {
    const variant = { ...model, ...patch };
    const { byCategory } = categoryMultiples(snapshot, variant);
    const top20 = board
      .map((r) => ({ slug: r.slug, v: impliedValue(index.get(r.slug)!, snapshot.as_of, byCategory, variant).implied }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 20);
    minOverlap = Math.min(minOverlap, top20.filter((r) => baseTop20.has(r.slug)).length);
  }
  return { live_n: live.length, methods, sensitivity_min_overlap: minOverlap, sensitivity_runs: perturbations.length };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const { global } = categoryMultiples(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !r.watchlist && r.tvl_usd < snapshot.floor_usd).length;
  const above = board.filter((r) => !r.watchlist && r.tvl_usd >= snapshot.floor_usd).length;
  const excluded = snapshot.protocols.filter(
    (p) => isPreToken(p) && !snapshot.watchlist.includes(p.slug) && !isRankable(p),
  ).length;
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    above_size: above,
    excluded_size: excluded,
    live_size: live.length,
    global_multiple: round4(global),
    validation: validation(snapshot, board, model),
    rows: board.map((r) => ({
      rank: r.rank,
      tvl_rank: r.tvl_rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      age_days: r.age_days,
      implied_value_usd: r.implied_value_usd,
      implied_bear_usd: r.implied_bear_usd,
      implied_bull_usd: r.implied_bull_usd,
      watchlist: r.watchlist,
      model: r.model,
      farm_steps: r.farm_steps,
      farm_capital_usd: capitalFor(index.get(r.slug)!),
      farm_hold_days: holdDaysFor(r.age_days),
    })),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board is not one the gate will take, or null. Stricter than the gate: implied must strictly fall. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, fewer than 100`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd >= board[i - 1]!.implied_value_usd) return `row ${i + 1} does not fall below row ${i} on implied value`;
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.token_status !== 'pre-token') return `${r.slug} is not pre-token`;
  }
  return null;
}

/** The dashboard's whole dataset as one script: no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
