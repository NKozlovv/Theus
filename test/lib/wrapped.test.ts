import { describe, expect, it } from 'vitest';
import { filledMonths, isWrappedReady, latestWrappedYear, wrappedStats } from '@/lib/wrapped/stats';
import type { Account, Transaction, TripDetails } from '@/lib/supabase/types';

let n = 0;
function tx(date: string, type: Transaction['type'], amount: number, extra: Partial<Transaction> = {}): Transaction {
  return {
    id: String(++n),
    budget_id: 'b',
    date,
    type,
    amount,
    currency: 'EUR',
    fx_rate: null,
    category: type === 'expense' ? 'Food' : null,
    subcategory: null,
    trip: null,
    account_id: 'a',
    comment: null,
    created_by: null,
    created_at: '',
    updated_at: '',
    ...extra,
  };
}

const account = { id: 'a', budget_id: 'b', name: 'IB', currency: 'EUR', opening_balance: 1000, sort_order: 0 } as Account;

const base = {
  accounts: [account],
  travelSubcategories: [],
  tripDetails: [] as TripDetails[],
  lots: [],
  priceHistory: null,
  hasBrokerAccount: true,
  fxRate: 1,
};

describe('wrapped unlocking', () => {
  const list = [tx('2025-12-05', 'expense', 10), tx('2026-11-05', 'expense', 10)];

  it('needs the year to be over and December entered', () => {
    expect(isWrappedReady(list, 2025, '2027-01-02')).toBe(true);
    expect(isWrappedReady(list, 2026, '2027-01-02')).toBe(false);
    const filled = [...list, tx('2026-12-01', 'income', 5)];
    expect(isWrappedReady(filled, 2026, '2026-12-31')).toBe(false);
    expect(isWrappedReady(filled, 2026, '2027-01-01')).toBe(true);
    expect(latestWrappedYear(list, '2027-01-02')).toBe(2025);
    expect(filledMonths(list, 2026)).toBe(1);
  });

  it('ignores a December with only transfers', () => {
    expect(isWrappedReady([tx('2026-12-01', 'adjustment', 5)], 2026, '2027-01-02')).toBe(false);
  });
});

describe('wrappedStats', () => {
  const transactions = [
    tx('2026-01-10', 'income', 3000),
    tx('2026-01-11', 'expense', 1000, { comment: 'Rent', category: 'Housing' }),
    tx('2026-02-01', 'income', 2000),
    tx('2026-02-02', 'expense', 2500),
    tx('2026-02-03', 'expense', -100),
    tx('2026-03-01', 'adjustment', 500),
    tx('2025-12-20', 'expense', 300, { category: 'Travel', trip: 'Japan' }),
    tx('2026-03-05', 'expense', 200, { category: 'Travel', trip: 'Japan' }),
    tx('2026-03-06', 'expense', 50, { category: 'Travel' }),
  ];
  const s = wrappedStats({ ...base, year: 2026, transactions });

  it('totals the year, refunds netted off and transfers left out', () => {
    expect(s.income).toBe(5000);
    expect(s.expense).toBe(3650);
    expect(s.saved).toBe(1350);
    expect(s.monthCount).toBe(3);
    expect(s.records.refunds).toBe(100);
    expect(s.records.bestMonth?.month).toBe(0);
    expect(s.records.priciestMonth?.month).toBe(1);
    expect(s.records.biggest.map((p) => p.amount)).toEqual([2500, 200, 50]);
  });

  it('lists five purchases, a recurring payment taking one place', () => {
    const rent = [1, 2, 3, 4].map((m) => tx(`2026-0${m}-01`, 'expense', 900, { category: 'Housing' }));
    const once = [800, 700, 600, 500, 400].map((a, i) => tx(`2026-05-0${i + 1}`, 'expense', a));
    const { biggest } = wrappedStats({ ...base, year: 2026, transactions: [...rent, ...once] }).records;
    expect(biggest.map((p) => [p.amount, p.times])).toEqual([
      [900, 4],
      [800, 1],
      [700, 1],
      [600, 1],
      [500, 1],
    ]);
  });

  it('leaves rent out of the purchases', () => {
    const list = [
      tx('2026-01-01', 'expense', 900, { category: 'Housing', subcategory: 'Rent' }),
      tx('2026-02-01', 'expense', 950, { category: 'Housing', comment: 'Miete Februar' }),
      tx('2026-03-01', 'expense', 300, { category: 'Travel', comment: 'Rent a car' }),
      tx('2026-04-01', 'expense', 100, { category: 'Fun', comment: 'Car rental' }),
    ];
    const { biggest } = wrappedStats({ ...base, year: 2026, transactions: list }).records;
    expect(biggest.map((p) => p.amount)).toEqual([300, 100]);
  });

  it('counts a trip with what was paid for it the year before', () => {
    expect(s.trips).toHaveLength(1);
    expect(s.trips[0]).toMatchObject({ name: 'Japan', total: 500 });
    expect(s.untaggedTravel).toBe(50);
  });

  it('splits the change in balance into saved and other', () => {
    expect(s.netWorth.start).toBe(700);
    expect(s.netWorth.end).toBe(2550);
    expect(s.netWorth.other).toBe(500);
    expect(s.netWorth.invested).toBe(0);
  });

  it('adds shares at market price and takes their cost out of cash', () => {
    const withLots = wrappedStats({
      ...base,
      year: 2026,
      transactions,
      lots: [{ id: 'l', type: 'buy', date: '2026-02-10', shares: 10, price: 10, fee: 0 }],
      priceHistory: [
        { date: '2026-02-10', close: 10 },
        { date: '2026-12-30', close: 15 },
      ],
    });
    expect(withLots.netWorth.invested).toBe(50);
    expect(withLots.netWorth.end).toBe(2600);
    expect(withLots.netWorth.other).toBe(500);
  });
});
