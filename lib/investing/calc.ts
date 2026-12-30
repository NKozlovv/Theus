/**
 * Investing math — pure. Value, return and yield are *derived* from lots
 * and the daily price history; nothing market-driven is ever written to the
 * transaction log, so cash "Saved" figures stay clean (see
 * docs/investing-rsu-migration.sql header).
 */

export interface Lot {
  id: string;
  type: 'buy' | 'open' | 'sell';
  date: string;
  shares: number;
  price: number;
  fee: number;
}

export interface PricePoint {
  date: string;
  close: number;
}

/** Cash paid for a buy, fee included. */
export const lotCost = (l: Lot) => l.shares * l.price + l.fee;
/** Cash received from a sale, fee deducted. */
export const sellProceeds = (l: Lot) => l.shares * l.price - l.fee;
/** Signed change in shares held. */
export const sharesDelta = (l: Lot) => (l.type === 'sell' ? -l.shares : l.shares);
/** Signed cash put into the position: positive for buys, negative for sales. */
export const netCash = (l: Lot) => (l.type === 'sell' ? -sellProceeds(l) : lotCost(l));

/** Float tolerance for share counts (brokers go to 4 decimals). */
const EPS = 1e-6;

export interface SaleResult {
  /** FIFO cost of the shares sold, their buy fees included. */
  cost: number;
  /** Proceeds after the sale fee, minus `cost`. */
  gain: number;
}

export interface Fifo {
  /** Shares still held. */
  shares: number;
  /** FIFO cost of the shares still held, buy fees included. */
  basis: number;
  /** Gain locked in by all sales. */
  realised: number;
  sales: Map<string, SaleResult>;
  /** The first sale that asks for more shares than were held, if any. */
  oversold: Lot | null;
}

/** Date order; on one day buys come before sales (the opening position first). */
function fifoOrder(a: Lot, b: Lot): number {
  const rank = (l: Lot) => (l.type === 'open' ? 0 : l.type === 'buy' ? 1 : 2);
  return a.date < b.date ? -1 : a.date > b.date ? 1 : rank(a) - rank(b);
}

/** First in, first out: each sale uses up the oldest shares still held. */
export function fifo(lots: Lot[]): Fifo {
  const queue: { shares: number; unit: number }[] = [];
  const sales = new Map<string, SaleResult>();
  let oversold: Lot | null = null;
  let realised = 0;
  for (const l of [...lots].sort(fifoOrder)) {
    if (l.type !== 'sell') {
      queue.push({ shares: l.shares, unit: lotCost(l) / l.shares });
      continue;
    }
    let left = l.shares;
    let cost = 0;
    while (left > EPS && queue.length > 0) {
      const head = queue[0]!;
      const take = Math.min(left, head.shares);
      cost += take * head.unit;
      head.shares -= take;
      left -= take;
      if (head.shares <= EPS) queue.shift();
    }
    if (left > EPS) oversold ??= l;
    const gain = sellProceeds(l) - cost;
    sales.set(l.id, { cost, gain });
    realised += gain;
  }
  return {
    shares: queue.reduce((a, q) => a + q.shares, 0),
    basis: queue.reduce((a, q) => a + q.shares * q.unit, 0),
    realised,
    sales,
    oversold,
  };
}

/**
 * The most new money at work at any one time. Selling and buying back
 * ("wash-out") doesn't count the same euros twice, which summing buys would.
 */
export function peakCash(flows: Lot[]): number {
  const order = (l: Lot) => (l.type === 'sell' ? 0 : 1);
  let running = 0;
  let peak = 0;
  for (const l of [...flows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : order(a) - order(b)))) {
    running += netCash(l);
    peak = Math.max(peak, running);
  }
  return peak;
}

/** Last close on or before `date` (first close if `date` precedes the history). */
export function priceOn(history: PricePoint[], date: string): number {
  if (history.length === 0) return 0;
  let lo = 0;
  let hi = history.length - 1;
  if (date < history[0]!.date) return history[0]!.close;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (history[mid]!.date <= date) lo = mid;
    else hi = mid - 1;
  }
  return history[lo]!.close;
}

export function valueAt(lots: Lot[], history: PricePoint[], date: string): number {
  const shares = lots.reduce((a, l) => (l.date <= date ? a + sharesDelta(l) : a), 0);
  return shares * priceOn(history, date);
}

const dayMs = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime();
};

export interface PeriodStats {
  /** Value at the start boundary. */
  sv: number;
  /** Value at the end boundary. */
  ev: number;
  /** Net cash put in during (start, end]: bought − sold. */
  inv: number;
  /** Cash spent on buys, fees included. */
  bought: number;
  /** Cash received from sales, after fees. */
  sold: number;
  /** Market move after fees: ev − sv − inv. */
  ret: number;
  /** Return as % of the money at work: start value + peak new money. */
  gain: number;
  /** Money-weighted yield %: each buy only counts for the part of the period it was invested. */
  yld: number;
  flows: Lot[];
}

export function period(lots: Lot[], history: PricePoint[], start: string, end: string): PeriodStats {
  const flows = lots.filter((l) => l.date > start && l.date <= end);
  const sv = valueAt(lots, history, start);
  const ev = valueAt(lots, history, end);
  const bought = flows.reduce((a, l) => (l.type === 'sell' ? a : a + lotCost(l)), 0);
  const sold = flows.reduce((a, l) => (l.type === 'sell' ? a + sellProceeds(l) : a), 0);
  const inv = bought - sold;
  const ret = ev - sv - inv;
  const span = Math.max(1, dayMs(end) - dayMs(start));
  const wInv = flows.reduce((a, l) => a + (netCash(l) * (dayMs(end) - dayMs(l.date))) / span, 0);
  const base = sv + wInv;
  const atWork = sv + peakCash(flows);
  return {
    sv,
    ev,
    inv,
    bought,
    sold,
    ret,
    gain: atWork > 0 ? (ret / atWork) * 100 : 0,
    yld: base > 0 ? (ret / base) * 100 : 0,
    flows,
  };
}

export interface PlanInput {
  contrib: number;
  inc: number;
  overrides?: Record<string, number>;
}

export interface Simulation {
  vals: number[];
  contribs: number[];
  yearly: { y: number; amt: number; base: number; growth: number; end: number }[];
}

/** Monthly-compounded projection from `v0`, contributing `amt/12` each month. */
export function simulate(v0: number, p: PlanInput, yieldPct: number, horizon: number): Simulation {
  const r = Math.pow(1 + yieldPct / 100, 1 / 12) - 1;
  const vals = [v0];
  const contribs = [0];
  const yearly: Simulation['yearly'] = [];
  let v = v0;
  let c = 0;
  for (let y = 1; y <= horizon; y++) {
    const base = p.contrib * Math.pow(1 + p.inc / 100, y - 1);
    const o = p.overrides?.[String(y)];
    const amt = o != null ? o : base;
    const start = v;
    for (let m = 0; m < 12; m++) v = v * (1 + r) + amt / 12;
    c += amt;
    vals.push(v);
    contribs.push(c);
    yearly.push({ y, amt, base, growth: v - start - amt, end: v });
  }
  return { vals, contribs, yearly };
}
