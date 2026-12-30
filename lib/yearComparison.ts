import { txToEUR } from '@/lib/money';
import { monthKey } from '@/lib/activeMonths';
import type { Transaction } from '@/lib/supabase/types';

export interface YearStats {
  year: number;
  /** Months with data that the figures cover. */
  months: number;
  income: number;
  expense: number;
  saved: number;
  /** saved / income, 0..1 (negative when overspent). Null without income. */
  savingsRate: number | null;
  /** Spending per month with data. */
  avgExpense: number;
}

export interface YearComparison {
  /** Every year with data up to the viewed one, newest first. */
  years: YearStats[];
  /** Viewed year against the one before, over only the months both have data for. Null when there are none. */
  headToHead: { current: YearStats; previous: YearStats; months: number[] } | null;
}

/**
 * Year against year. The head-to-head compares like with like (Jan–Mar against
 * Jan–Mar), so a half-finished year isn't judged against a full one with its
 * holidays and Christmas in it.
 */
export function yearComparison(args: {
  transactions: Transaction[];
  fxRate: number;
  year: number;
  /** 0-indexed last month of `year` to count. */
  month: number;
}): YearComparison {
  const { transactions, fxRate, year, month } = args;
  const lastKey = monthKey(year, month);

  const byMonth = new Map<string, { income: number; expense: number }>();
  for (const t of transactions) {
    if (t.type === 'adjustment') continue;
    const key = t.date.slice(0, 7);
    if (key > lastKey) continue;
    let m = byMonth.get(key);
    if (!m) byMonth.set(key, (m = { income: 0, expense: 0 }));
    m[t.type] += txToEUR(t, fxRate);
  }

  function stats(y: number, months: number[]): YearStats {
    let income = 0;
    let expense = 0;
    for (const m of months) {
      const v = byMonth.get(monthKey(y, m))!;
      income += v.income;
      expense += v.expense;
    }
    return {
      year: y,
      months: months.length,
      income,
      expense,
      saved: income - expense,
      savingsRate: income > 0 ? (income - expense) / income : null,
      avgExpense: months.length > 0 ? expense / months.length : 0,
    };
  }
  const monthsOf = (y: number) =>
    Array.from({ length: 12 }, (_, m) => m).filter((m) => byMonth.has(monthKey(y, m)));

  const yearsWithData = [...new Set([...byMonth.keys()].map((k) => Number(k.slice(0, 4))))].sort(
    (a, b) => b - a,
  );
  const before = new Set(monthsOf(year - 1));
  const shared = monthsOf(year).filter((m) => before.has(m));

  return {
    years: yearsWithData.map((y) => stats(y, monthsOf(y))),
    headToHead:
      shared.length > 0
        ? { current: stats(year, shared), previous: stats(year - 1, shared), months: shared }
        : null,
  };
}
