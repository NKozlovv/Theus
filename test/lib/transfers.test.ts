import { describe, it, expect } from 'vitest';
import { pairTransfers } from '@/lib/transactions/transfers';
import type { Transaction } from '@/lib/supabase/types';

let n = 0;
const leg = (account_id: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`,
  budget_id: 'b',
  date: '2026-11-01',
  type: 'adjustment',
  amount,
  currency: 'EUR',
  fx_rate: null,
  category: 'Adjustment',
  subcategory: null,
  trip: null,
  account_id,
  comment: 'Sparkasse → IB',
  created_by: null,
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
  ...extra,
});

const kinds = (items: Transaction[]) => pairTransfers(items).map((e) => e.kind);

describe('pairTransfers', () => {
  it('collapses two legs into one, whichever comes first', () => {
    const [entry, ...rest] = pairTransfers([leg('ib', 5000), leg('spk', -5000)]);
    expect(rest).toHaveLength(0);
    expect(entry?.kind === 'transfer' && entry.transfer.from.account_id).toBe('spk');
  });

  it('pairs across currencies only when saved together', () => {
    const usd = { currency: 'USD' as const };
    expect(kinds([leg('spk', -100), leg('deel', 108, usd)])).toEqual(['transfer']);
    expect(kinds([leg('spk', -100), leg('deel', 108, { ...usd, created_at: 'later' })])).toEqual(['tx', 'tx']);
  });

  it('leaves unrelated adjustments alone', () => {
    const later = { created_at: 'later', comment: null };
    expect(kinds([leg('a', -100, { comment: null }), leg('b', 100, later)])).toEqual(['tx', 'tx']);
    expect(kinds([leg('a', -100), leg('a', 100)])).toEqual(['tx', 'tx']);
    expect(kinds([leg('a', -100), leg('b', 100, { comment: 'other' })])).toEqual(['tx', 'tx']);
  });

  it('keeps two identical transfers as two rows', () => {
    expect(kinds([leg('a', -300), leg('b', 300), leg('a', -300), leg('b', 300)])).toEqual(['transfer', 'transfer']);
  });
});
