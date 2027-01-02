/**
 * Year-end "wrapped": everything /wrapped shows about one calendar year.
 * Pure; covered by test/lib/wrapped.test.ts.
 */

import { accountBalanceEURAt } from '@/lib/balance';
import { daysBetweenInclusive } from '@/lib/date';
import { netCash, period, valueAt, type Lot, type PricePoint } from '@/lib/investing/calc';
import { txToEUR } from '@/lib/money';
import { categoryDisplayName, isTravelCategory } from '@/lib/transactions/constants';
import { countWhole, mergeSplits } from '@/lib/transactions/splits';
import { tripSummaries } from '@/lib/trips/summary';
import { yearComparison, type YearStats } from '@/lib/yearComparison';
import type { Account, Subcategory, Transaction, TripDetails } from '@/lib/supabase/types';

/**
 * A year is wrapped once it is over and its December has been entered.
 * `today` is 'YYYY-MM-DD' in the user's timezone.
 */
export function isWrappedReady(transactions: Transaction[], year: number, today: string): boolean {
  if (year >= Number(today.slice(0, 4))) return false;
  const december = `${year}-12`;
  return transactions.some((t) => t.type !== 'adjustment' && t.date.startsWith(december));
}

/** The latest year that can be opened, or null if there is none. */
export function latestWrappedYear(transactions: Transaction[], today: string): number | null {
  const years = new Set(transactions.map((t) => Number(t.date.slice(0, 4))));
  return [...years].sort((a, b) => b - a).find((y) => isWrappedReady(transactions, y, today)) ?? null;
}

/** How many months of `year` have income or expense entries. */
export function filledMonths(transactions: Transaction[], year: number): number {
  const prefix = `${year}-`;
  const months = new Set<string>();
  for (const t of transactions) {
    if (t.type !== 'adjustment' && t.date.startsWith(prefix)) months.add(t.date.slice(0, 7));
  }
  return months.size;
}

export interface MonthFigure {
  /** 0-indexed. */
  month: number;
  income: number;
  expense: number;
  net: number;
  hasData: boolean;
}

export interface CategoryFigure {
  name: string;
  amount: number;
  /** Share of the year's spending, 0..1. */
  share: number;
}

export interface TripFigure {
  name: string;
  total: number;
  days: number;
  travelers: number;
  perPersonDay: number;
}

export interface Purchase {
  amount: number;
  label: string;
  /** 0-indexed month of the payment (the first one, when it recurs). */
  month: number;
  /** Payments folded into this entry: 1 unless it recurs. */
  times: number;
}

export interface NetWorthFigures {
  start: number;
  end: number;
  /** Month-ends, from 31 December before the year to 31 December of it. */
  points: number[];
  saved: number;
  /** Market move after fees. Null when there are lots but no price history. */
  invested: number | null;
  /** Exchange rates, balance corrections and anything else. */
  other: number;
}

export interface WrappedStats {
  year: number;
  /** Months with data. */
  monthCount: number;
  income: number;
  expense: number;
  saved: number;
  /** saved / income; null without income. */
  savingsRate: number | null;
  avgIncome: number;
  avgExpense: number;
  savedPerDay: number;
  months: MonthFigure[];
  /** Largest first, at most six plus "Everything else". */
  categories: CategoryFigure[];
  /** Trips that ended in this year, biggest first. */
  trips: TripFigure[];
  tripDays: number;
  /** Some trip has no dates of its own, so its length is a guess. */
  tripDaysEstimated: boolean;
  /** Travel spending this year without a trip tag. */
  untaggedTravel: number;
  records: {
    entries: number;
    bestMonth: MonthFigure | null;
    priciestMonth: MonthFigure | null;
    quietestMonth: MonthFigure | null;
    /** Top five, biggest first. */
    biggest: Purchase[];
    topCategory: { name: string; count: number } | null;
    refunds: number;
  };
  netWorth: NetWorthFigures;
  previous: { current: YearStats; previous: YearStats; months: number } | null;
}

export function wrappedStats(args: {
  year: number;
  accounts: Account[];
  transactions: Transaction[];
  travelSubcategories: Subcategory[];
  tripDetails: TripDetails[];
  lots: Lot[];
  /** Null when market data is unavailable. */
  priceHistory: PricePoint[] | null;
  /** Whether lots are paid for out of a cash account (lib/investing/broker.ts). */
  hasBrokerAccount: boolean;
  fxRate: number;
}): WrappedStats {
  const { year, accounts, transactions, fxRate } = args;
  const prefix = `${year}-`;
  const ofYear = transactions.filter((t) => t.date.startsWith(prefix) && t.type !== 'adjustment');

  const months: MonthFigure[] = Array.from({ length: 12 }, (_, month) => ({
    month,
    income: 0,
    expense: 0,
    net: 0,
    hasData: false,
  }));
  const byCategory = new Map<string, number>();
  const countByCategory = new Map<string, number>();
  let refunds = 0;
  let untaggedTravel = 0;

  for (const t of ofYear) {
    const m = months[Number(t.date.slice(5, 7)) - 1]!;
    const eur = txToEUR(t, fxRate);
    m.hasData = true;
    if (t.type === 'income') {
      m.income += eur;
      continue;
    }
    m.expense += eur;
    const name = categoryDisplayName(t.category);
    byCategory.set(name, (byCategory.get(name) ?? 0) + eur);
    if (eur < 0) refunds -= eur;
    else countByCategory.set(name, (countByCategory.get(name) ?? 0) + 1);
    if (isTravelCategory(t.category) && !(t.trip ?? '').trim()) untaggedTravel += eur;
  }
  for (const m of months) m.net = m.income - m.expense;

  const active = months.filter((m) => m.hasData);
  const income = active.reduce((s, m) => s + m.income, 0);
  const expense = active.reduce((s, m) => s + m.expense, 0);
  const saved = income - expense;

  const ranked = [...byCategory]
    .filter(([, amount]) => amount > 0)
    .sort((a, b) => b[1] - a[1]);
  const shown = ranked.length > 7 ? ranked.slice(0, 6) : ranked;
  const rest = ranked.slice(shown.length).reduce((s, [, amount]) => s + amount, 0);
  if (rest > 0) shown.push(['Everything else', rest]);
  const ofSpend = ranked.reduce((s, [, amount]) => s + amount, 0);
  const categories = shown.map(([name, amount]) => ({ name, amount, share: amount / ofSpend }));

  // A trip belongs to the year it ended in, with everything paid for it — the
  // flights bought the December before included.
  const summaries = tripSummaries({
    transactions,
    travelSubcategories: args.travelSubcategories,
    tripDetails: args.tripDetails,
    fxRate,
  })
    .filter((t) => t.toDate.startsWith(prefix) && t.total > 0)
    .sort((a, b) => b.total - a.total);
  const trips = summaries.map((t) => ({
    name: t.trip,
    total: t.total,
    days: t.days,
    travelers: t.travelers,
    perPersonDay: t.perPersonDay,
  }));

  const best = [...active].sort((a, b) => b.net - a.net)[0] ?? null;
  const bySpend = [...active].sort((a, b) => b.expense - a.expense);
  const topCount = [...countByCategory].sort((a, b) => b[1] - a[1])[0];

  return {
    year,
    monthCount: active.length,
    income,
    expense,
    saved,
    savingsRate: income > 0 ? saved / income : null,
    avgIncome: active.length > 0 ? income / active.length : 0,
    avgExpense: active.length > 0 ? expense / active.length : 0,
    savedPerDay: saved / daysBetweenInclusive(`${year}-01-01`, `${year}-12-31`),
    months,
    categories,
    trips,
    tripDays: trips.reduce((s, t) => s + t.days, 0),
    tripDaysEstimated: summaries.some((t) => !t.datesAreExplicit),
    untaggedTravel,
    records: {
      entries: countWhole(ofYear),
      bestMonth: best,
      priciestMonth: bySpend[0] ?? null,
      quietestMonth: bySpend[bySpend.length - 1] ?? null,
      biggest: biggestPurchases(ofYear, fxRate, 5),
      topCategory: topCount ? { name: topCount[0], count: topCount[1] } : null,
      refunds,
    },
    netWorth: netWorth({ ...args, accounts, saved }),
    previous: previousYear(transactions, fxRate, year),
  };
}

/**
 * The year's biggest purchases. Rent isn't one. Insurance and the like — the same amount in the same
 * category in three or more months — takes one place rather than filling the list.
 */
const RENT = /\b(rent|miete)\b/i;

function isRent(t: Transaction): boolean {
  if (RENT.test(t.category ?? '') || RENT.test(t.subcategory ?? '')) return true;
  // "Rent a car" on a trip is a purchase; a rent payment noted as such is not.
  return !isTravelCategory(t.category) && RENT.test(t.comment ?? '');
}

function biggestPurchases(ofYear: Transaction[], fxRate: number, count: number): Purchase[] {
  const paid = mergeSplits(ofYear)
    .filter((t) => t.type === 'expense' && t.amount > 0 && !isRent(t))
    .sort((a, b) => a.date.localeCompare(b.date));
  const key = (t: Transaction) =>
    [categoryDisplayName(t.category), t.subcategory ?? '', t.currency, t.amount.toFixed(2)].join('|');
  const monthsByKey = new Map<string, Set<string>>();
  for (const t of paid) {
    const months = monthsByKey.get(key(t)) ?? new Set<string>();
    monthsByKey.set(key(t), months.add(t.date.slice(0, 7)));
  }

  const entries = new Map<string, Purchase>();
  for (const t of paid) {
    const recurring = monthsByKey.get(key(t))!.size >= 3;
    const id = recurring ? key(t) : t.id;
    const entry = entries.get(id);
    if (entry) {
      entry.times += 1;
      continue;
    }
    entries.set(id, {
      amount: txToEUR(t, fxRate),
      label: (t.comment ?? '').trim() || categoryDisplayName(t.category),
      month: Number(t.date.slice(5, 7)) - 1,
      times: 1,
    });
  }
  return [...entries.values()].sort((a, b) => b.amount - a.amount).slice(0, count);
}

function netWorth(args: {
  year: number;
  saved: number;
  accounts: Account[];
  transactions: Transaction[];
  lots: Lot[];
  priceHistory: PricePoint[] | null;
  hasBrokerAccount: boolean;
  fxRate: number;
}): NetWorthFigures {
  const { year, saved, accounts, transactions, lots, fxRate, hasBrokerAccount } = args;
  const history = args.priceHistory && args.priceHistory.length > 0 ? args.priceHistory : null;
  const dates = [
    `${year - 1}-12-31`,
    ...Array.from({ length: 12 }, (_, m) => {
      const last = new Date(year, m + 1, 0).getDate();
      return `${year}-${String(m + 1).padStart(2, '0')}-${last}`;
    }),
  ];
  const points = dates.map((date) => {
    let total = accounts.reduce(
      (s, account) => s + accountBalanceEURAt({ account, date, transactions, fxRate }),
      0,
    );
    // Shares are worth their price that day; what was paid for them has left
    // the broker account, which the transaction log doesn't record.
    if (history) {
      total += valueAt(lots, history, date);
      if (hasBrokerAccount) {
        total -= lots.reduce((s, l) => (l.date <= date ? s + netCash(l) : s), 0);
      }
    }
    return total;
  });
  const start = points[0]!;
  const end = points[12]!;
  const invested = history
    ? period(lots, history, dates[0]!, dates[12]!).ret
    : lots.length > 0
      ? null
      : 0;
  return { start, end, points, saved, invested, other: end - start - saved - (invested ?? 0) };
}

function previousYear(
  transactions: Transaction[],
  fxRate: number,
  year: number,
): WrappedStats['previous'] {
  const { headToHead } = yearComparison({ transactions, fxRate, year, month: 11 });
  return headToHead
    ? {
        current: headToHead.current,
        previous: headToHead.previous,
        months: headToHead.months.length,
      }
    : null;
}
