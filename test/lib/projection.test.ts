import { describe, expect, it } from 'vitest';
import { projectedBalance } from '@/lib/forecast/projection';
import type { Transaction } from '@/lib/supabase/types';

const tx = (date: string, type: 'income' | 'expense', amount: number) =>
  ({ id: date + type, date, type, amount, currency: 'EUR', fx_rate: null }) as Transaction;

// November is the last completed month, so one month is still to come.
const base = { balanceNow: 10000, avgNet: 1000, monthsAhead: 1, fxRate: 1, year: 2026, month: 10 };

describe('projectedBalance', () => {
  it('adds the average to today’s balance', () => {
    expect(projectedBalance({ ...base, transactions: [] })).toBe(11000);
  });

  it('does not count what is already entered twice', () => {
    expect(projectedBalance({ ...base, transactions: [tx('2026-12-05', 'income', 400)] })).toBe(10600);
  });

  it('stays at today’s balance once more than the average is entered', () => {
    expect(projectedBalance({ ...base, transactions: [tx('2026-12-01', 'income', 5000)] })).toBe(10000);
  });

  it('looks at next year’s months when December was the last one', () => {
    const list = [tx('2027-01-03', 'income', 500)];
    expect(projectedBalance({ ...base, month: 11, monthsAhead: 12, transactions: list })).toBe(21500);
  });
});
