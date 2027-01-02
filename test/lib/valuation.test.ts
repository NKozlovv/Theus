import { describe, expect, it } from 'vitest';
import { accountBalanceNativeAt, monthTotalsEUR, totalBalanceEUR } from '@/lib/balance';
import { portfolioRows } from '@/lib/investing/valuation';
import type { Lot } from '@/lib/investing/calc';
import type { Account, Transaction } from '@/lib/supabase/types';

const account = { id: 'ib', budget_id: 'b', name: 'IB', currency: 'EUR', opening_balance: 1000, sort_order: 0 } as Account;
const lots: Lot[] = [
  { id: '1', type: 'buy', date: '2026-01-10', shares: 10, price: 50, fee: 2 },
  { id: '2', type: 'sell', date: '2026-03-10', shares: 4, price: 70, fee: 1 },
];
const history = [
  { date: '2026-01-10', close: 50 },
  { date: '2026-02-10', close: 60 },
  { date: '2026-03-10', close: 70 },
  { date: '2026-04-10', close: 80 },
];

const balanceAt = (rows: Transaction[], date: string) =>
  accountBalanceNativeAt({ accountId: 'ib', date, openingBalance: 1000, transactions: rows });

describe('portfolioRows', () => {
  const rows = portfolioRows({ account, lots, history });

  it('makes the broker balance cash left over plus shares at market price', () => {
    expect(balanceAt(rows, '2026-01-09')).toBe(1000);
    // 1000 - 502 spent + 10 × 60
    expect(balanceAt(rows, '2026-02-15')).toBeCloseTo(1098);
    // 1000 - 502 + 279 received + 6 × 80
    expect(balanceAt(rows, '2026-12-31')).toBeCloseTo(1257);
    expect(totalBalanceEUR({ accounts: [account], transactions: rows, fxRate: 1 })).toBeCloseTo(1257);
  });

  it('never counts as income or spending', () => {
    expect(monthTotalsEUR({ transactions: rows, year: 2026, month: 1, fxRate: 1 })).toEqual({ income: 0, expense: 0, net: 0 });
  });

  it('falls back to the prices paid when there is no market data', () => {
    const offline = portfolioRows({ account, lots, history: null });
    expect(balanceAt(offline, '2026-12-31')).toBeCloseTo(1000 - 502 + 279 + 6 * 70);
  });
});
