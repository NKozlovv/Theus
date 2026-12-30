import { describe, it, expect } from 'vitest';
import {
  completeSplit,
  countWhole,
  mergeSplits,
  splitGroups,
  splitRemainder,
} from '@/lib/transactions/splits';
import { pairTransfers } from '@/lib/transactions/transfers';
import type { Transaction } from '@/lib/supabase/types';

const part = (category: string | null, amount: number) => ({
  category,
  subcategory: null,
  trip: null,
  amount,
});
const row = (id: string, amount: number, category: string | null, split_id: string | null) =>
  ({
    id,
    amount,
    category,
    split_id,
    type: 'expense',
    date: '2026-12-01',
    currency: 'EUR',
  }) as Transaction;

describe('completeSplit', () => {
  it('puts the unassigned rest in its own uncategorised row', () => {
    expect(
      completeSplit(100, [part('Clothes', 30), part('Gifts', 20)])!.map((p) => [
        p.category,
        p.amount,
      ]),
    ).toEqual([
      ['Clothes', 30],
      ['Gifts', 20],
      [null, 50],
    ]);
  });

  it('adds no rest row when fully assigned, without float leftovers', () => {
    expect(completeSplit(0.3, [part('A', 0.1), part('B', 0.2)])).toHaveLength(2);
    expect(splitRemainder(100, [{ amount: 33.33 }, { amount: 33.33 }, { amount: 33.33 }])).toBe(
      0.01,
    );
  });

  it('refuses parts above the total, and parts without category or amount', () => {
    expect(completeSplit(100, [part('A', 60), part('B', 40.01)])).toBeNull();
    expect(completeSplit(100, [part(null, 10)])).toBeNull();
    expect(completeSplit(100, [part('A', 0)])).toBeNull();
    expect(completeSplit(100, [part('A', -10)])).toBeNull();
  });

  it('keeps a refund negative in every part', () => {
    expect(completeSplit(-50, [part('A', 20)])!.map((p) => p.amount)).toEqual([-20, -30]);
  });
});

describe('split rows', () => {
  const rows = [
    row('r', 50, null, 's'),
    row('x', 9, 'Food', null),
    row('b', 20, 'Gifts', 's'),
    row('c', 30, 'Clothes', 's'),
  ];

  it('orders parts by size with the rest last', () => {
    expect(
      splitGroups(rows)
        .get('s')!
        .map((t) => t.id),
    ).toEqual(['c', 'b', 'r']);
  });

  it('counts and merges a split as one transaction', () => {
    expect(countWhole(rows)).toBe(2);
    expect(mergeSplits(rows).map((t) => t.amount)).toEqual([100, 9]);
  });

  it('lists a split as one entry', () => {
    expect(pairTransfers(rows).map((e) => e.kind)).toEqual(['split', 'tx']);
  });
});
