import { describe, it, expect } from 'vitest';
import { monthsWithActivity, rollingYear } from '@/lib/activeMonths';
import { burnRatesEUR, forecastYear, rollingAverages } from '@/lib/balance';
import { categoriesSummary } from '@/lib/categories/summary';
import { buildTrendMonths, rollingAverage } from '@/lib/categories/monthlyTrend';
import { projectionTarget, resolveViewPeriod } from '@/lib/viewPeriod';
import { yearComparison } from '@/lib/yearComparison';
import type { Category, Transaction } from '@/lib/supabase/types';

const tx = (date: string, type: Transaction['type'], amount: number, category = 'Food') =>
  ({
    id: date + type + amount,
    date,
    type,
    amount,
    category,
    currency: 'EUR',
    fx_rate: null,
  }) as Transaction;
const month = (y: number, m: number, income: number, expense: number) => {
  const d = `${y}-${String(m).padStart(2, '0')}-15`;
  return [tx(d, 'income', income, 'Salary'), tx(d, 'expense', expense)];
};
/** 2025: earns 1000, spends 800. 2026: spends 700. */
const y2025 = Array.from({ length: 12 }, (_, i) => month(2025, i + 1, 1000, 800)).flat();
const y2026 = Array.from({ length: 12 }, (_, i) => month(2026, i + 1, 1000, 700)).flat();
const DATA = [...y2025, ...y2026];
const active = monthsWithActivity(DATA);

describe('resolveViewPeriod', () => {
  it('stays on the old year in January until the new one has data', () => {
    expect(resolveViewPeriod(new Date(2027, 0, 10), active, null)).toEqual({
      years: [2026, 2025],
      year: 2026,
      month: 11,
      isPast: false,
    });
    // February, January not entered yet.
    expect(resolveViewPeriod(new Date(2027, 1, 3), active, null).year).toBe(2026);
    const withJan = monthsWithActivity([...DATA, ...month(2027, 1, 1000, 500)]);
    expect(resolveViewPeriod(new Date(2027, 1, 3), withJan, null)).toMatchObject({
      year: 2027,
      month: 0,
    });
  });

  it('shows a past year whole, and ignores a year that is not there', () => {
    const now = new Date(2026, 11, 30);
    expect(resolveViewPeriod(now, active, 2025)).toMatchObject({
      year: 2025,
      month: 11,
      isPast: true,
    });
    expect(resolveViewPeriod(now, active, 1999)).toMatchObject({
      year: 2026,
      month: 10,
      isPast: false,
    });
  });

  it('needs only the first and latest month, as the top bar passes', () => {
    const now = new Date(2027, 0, 10);
    expect(resolveViewPeriod(now, new Set(['2025-01', '2026-12']), 2025)).toEqual(
      resolveViewPeriod(now, active, 2025),
    );
  });

  it('projects on to the next December once a year is complete', () => {
    expect(projectionTarget(2026, 10)).toEqual({ year: 2026, monthsAhead: 1 });
    expect(projectionTarget(2026, 11)).toEqual({ year: 2027, monthsAhead: 12 });
  });
});

describe('12-month averages', () => {
  const withJan = [...DATA, ...month(2027, 1, 1000, 1900)];

  it('carry on over New Year', () => {
    // Feb–Dec 2026 at 700 plus one January at 1900.
    const avg = rollingAverages({ transactions: withJan, year: 2027, endMonth: 0, fxRate: 1 });
    expect(avg.months).toBe(12);
    expect(avg.avgExpense).toBe((11 * 700 + 1900) / 12);
    expect(
      burnRatesEUR({
        transactions: withJan,
        year: 2027,
        endMonth: 0,
        fxRate: 1,
        kind: 'expense',
      })[0],
    ).toMatchObject({
      thisMonth: 1900,
      avgMonthly: 800,
      monthsActive: 12,
    });
  });

  it('are exactly the calendar year for a finished one', () => {
    expect(rollingYear(active, 2025, 11)).toEqual({ from: '2025-01', to: '2025-12', months: 12 });
    expect(
      rollingAverages({ transactions: DATA, year: 2025, endMonth: 11, fxRate: 1 }).avgExpense,
    ).toBe(800);
  });

  it('project the cash flow months still to come', () => {
    const buckets = forecastYear({ transactions: withJan, year: 2027, endMonth: 0, fxRate: 1 });
    expect(buckets[0]).toMatchObject({ expense: 1900, projected: false });
    expect(buckets[1]).toMatchObject({ expense: 800, projected: true });
  });

  it('keep the year total to the calendar year', () => {
    const [food] = categoriesSummary({
      categories: [{ id: 'c', budget_id: 'b', name: 'Food', kind: 'expense' } as Category],
      subcategoriesById: {},
      transactions: withJan,
      fxRate: 1,
      kind: 'expense',
      year: 2027,
      month: 0,
    });
    expect(food).toMatchObject({ thisMonth: 1900, ytd: 1900, avgMonthly: 800 });
  });

  it('match in Trends, which reaches back past the visible months', () => {
    const months = buildTrendMonths(2027, 0, 12);
    expect(months[0]).toMatchObject({ year: 2026, month: 1 });
    expect(rollingAverage([999, ...Array(11).fill(700), 1900], 12)).toBe(800);
  });
});

describe('yearComparison', () => {
  it('compares only the months both years have', () => {
    const data = [...y2025.slice(6), ...y2026.slice(0, 10)]; // 2025 from April, 2026 through May
    const { headToHead, years } = yearComparison({
      transactions: data,
      fxRate: 1,
      year: 2026,
      month: 4,
    });
    expect(headToHead!.months).toEqual([3, 4]);
    expect(headToHead!.current).toMatchObject({ savingsRate: 0.3, avgExpense: 700 });
    expect(headToHead!.previous).toMatchObject({ savingsRate: 0.2, avgExpense: 800 });
    expect(years.map((y) => [y.year, y.months])).toEqual([
      [2026, 5],
      [2025, 9],
    ]);
  });

  it('leaves out later months and years, and has no duel without a previous year', () => {
    const r = yearComparison({ transactions: DATA, fxRate: 1, year: 2025, month: 11 });
    expect(r.years.map((y) => y.year)).toEqual([2025]);
    expect(r.headToHead).toBeNull();
  });
});
