import { txToEUR } from '@/lib/money';
import { inRollingYear, monthKey, monthsWithActivity, rollingYear } from '@/lib/activeMonths';
import type { Category, Subcategory, Transaction } from '@/lib/supabase/types';

export interface CategorySummary {
  category: Category;
  /** Spend (or income) in the current month, EUR. */
  thisMonth: number;
  /** Monthly average over the last 12 months — proxy for "budget" since we don't store one. */
  avgMonthly: number;
  /** Total of the calendar year so far. */
  ytd: number;
  /** Transactions counted in the current month. */
  txCountThisMonth: number;
  /** Number of subcategories. */
  subCount: number;
  /** This-month-vs-avg pct change (this/avg − 1) * 100. Positive = over avg. */
  pctVsAvg: number;
  /** True when thisMonth exceeds avg by ≥1% (used for "over" tinting). */
  over: boolean;
}

export interface SubcategorySummary {
  subcategory: Subcategory;
  thisMonth: number;
  ytd: number;
  /** 12-month average — same "budget" proxy as CategorySummary.avgMonthly. */
  avgMonthly: number;
  txCountThisMonth: number;
}

/**
 * Per-category summary for the Categories page.
 *
 * "Budget" is unavailable in the schema; we use the average of the 12 months
 * ending with this one as a proxy, over months that have any income/expense
 * data. `ytd` is separate: this calendar year only.
 */
export function categoriesSummary(args: {
  categories: Category[];
  subcategoriesById: Record<string, Subcategory[]>;
  transactions: Transaction[];
  fxRate: number;
  kind: 'expense' | 'income';
  year: number;
  month: number; // 0-indexed
}): CategorySummary[] {
  const { categories, subcategoriesById, transactions, fxRate, kind, year, month } = args;
  // Months with data only — an empty month isn't a month of zero spend.
  const window = rollingYear(monthsWithActivity(transactions), year, month);

  // Per-category counters.
  const rollingByName = new Map<string, number>();
  const ytdByName = new Map<string, number>();
  const monthByName = new Map<string, number>();
  const txCountByName = new Map<string, number>();

  for (const t of transactions) {
    if (t.type !== kind) continue;
    if (!inRollingYear(window, t.date)) continue;
    const key = (t.category ?? '').trim();
    if (!key) continue;
    const eur = txToEUR(t, fxRate);
    rollingByName.set(key, (rollingByName.get(key) ?? 0) + eur);
    if (t.date >= monthKey(year, 0)) ytdByName.set(key, (ytdByName.get(key) ?? 0) + eur);
    if (t.date.startsWith(window.to)) {
      monthByName.set(key, (monthByName.get(key) ?? 0) + eur);
      txCountByName.set(key, (txCountByName.get(key) ?? 0) + 1);
    }
  }

  return categories.map((c) => {
    const ytd = ytdByName.get(c.name) ?? 0;
    const thisMonth = monthByName.get(c.name) ?? 0;
    const avgMonthly = window.months > 0 ? (rollingByName.get(c.name) ?? 0) / window.months : 0;
    const pctVsAvg = avgMonthly > 0 ? (thisMonth / avgMonthly - 1) * 100 : 0;
    return {
      category: c,
      thisMonth,
      avgMonthly,
      ytd,
      txCountThisMonth: txCountByName.get(c.name) ?? 0,
      subCount: (subcategoriesById[c.id] ?? []).length,
      pctVsAvg,
      over: avgMonthly > 0 && thisMonth > avgMonthly * 1.01,
    };
  });
}

/** Per-subcategory summary inside a single category, current month + YTD. */
export function subcategoriesSummary(args: {
  category: Category;
  subcategories: Subcategory[];
  transactions: Transaction[];
  fxRate: number;
  kind: 'expense' | 'income';
  year: number;
  month: number;
}): SubcategorySummary[] {
  const { category, subcategories, transactions, fxRate, kind, year, month } = args;
  // Months with data only — an empty month isn't a month of zero spend.
  const window = rollingYear(monthsWithActivity(transactions), year, month);
  const rollingBySub = new Map<string, number>();
  const ytdBySub = new Map<string, number>();
  const monthBySub = new Map<string, number>();
  const txCountBySub = new Map<string, number>();

  for (const t of transactions) {
    if (t.type !== kind) continue;
    if ((t.category ?? '').trim() !== category.name) continue;
    const sub = (t.subcategory ?? '').trim();
    if (!sub) continue;
    if (!inRollingYear(window, t.date)) continue;
    const eur = txToEUR(t, fxRate);
    rollingBySub.set(sub, (rollingBySub.get(sub) ?? 0) + eur);
    if (t.date >= monthKey(year, 0)) ytdBySub.set(sub, (ytdBySub.get(sub) ?? 0) + eur);
    if (t.date.startsWith(window.to)) {
      monthBySub.set(sub, (monthBySub.get(sub) ?? 0) + eur);
      txCountBySub.set(sub, (txCountBySub.get(sub) ?? 0) + 1);
    }
  }

  return subcategories.map((s) => {
    const ytd = ytdBySub.get(s.name) ?? 0;
    return {
      subcategory: s,
      thisMonth: monthBySub.get(s.name) ?? 0,
      ytd,
      avgMonthly: window.months > 0 ? (rollingBySub.get(s.name) ?? 0) / window.months : 0,
      txCountThisMonth: txCountBySub.get(s.name) ?? 0,
    };
  });
}
