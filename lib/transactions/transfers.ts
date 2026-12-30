import { splitGroups } from '@/lib/transactions/splits';
import type { Transaction } from '@/lib/supabase/types';

export interface Transfer {
  /** The leg money left from (negative adjustment). */
  from: Transaction;
  /** The leg money arrived on (positive adjustment). */
  to: Transaction;
}

export type ListEntry =
  | { kind: 'tx'; tx: Transaction }
  | { kind: 'transfer'; transfer: Transfer }
  /** The visible parts of a split transaction — a filter may have left out others. */
  | { kind: 'split'; splitId: string; parts: Transaction[] };

/**
 * Collapses the two rows of each transfer into one list entry. Display only:
 * the database keeps both, and nothing links them, so a pair is recognised by
 * date, note, opposite signs and different accounts — plus either having been
 * written in the same insert, or moving the same amount in the same currency.
 * Anything that doesn't match stays as its own row. Parts of a split
 * (lib/transactions/splits.ts) are gathered into one entry as well.
 */
export function pairTransfers(items: Transaction[]): ListEntry[] {
  const note = (t: Transaction) => (t.comment ?? '').trim();
  const sameMoney = (a: Transaction, b: Transaction) =>
    a.currency === b.currency && Math.abs(a.amount + b.amount) < 0.005;
  const canPair = (a: Transaction, b: Transaction) =>
    a.type === 'adjustment' &&
    b.type === 'adjustment' &&
    a.date === b.date &&
    !!a.account_id &&
    !!b.account_id &&
    a.account_id !== b.account_id &&
    a.amount * b.amount < 0 &&
    note(a) === note(b);
  const rules: ((a: Transaction, b: Transaction) => boolean)[] = [
    // Same insert: the exact opposite first, so identical notes don't cross over.
    (a, b) => a.created_at === b.created_at && sameMoney(a, b),
    (a, b) => a.created_at === b.created_at && a.currency !== b.currency,
    // Older or separately entered pairs. A note is required here, or two
    // unrelated balance corrections of the same size would be merged.
    (a, b) => note(a) !== '' && sameMoney(a, b),
  ];

  const partner = new Map<string, Transaction>();
  for (const rule of rules) {
    for (const a of items) {
      if (partner.has(a.id)) continue;
      const b = items.find((x) => !partner.has(x.id) && canPair(a, x) && rule(a, x));
      if (!b) continue;
      partner.set(a.id, b);
      partner.set(b.id, a);
    }
  }

  const out: ListEntry[] = [];
  const done = new Set<string>();
  const splits = splitGroups(items);
  for (const tx of items) {
    if (done.has(tx.id)) continue;
    if (tx.split_id) {
      const parts = splits.get(tx.split_id)!;
      for (const p of parts) done.add(p.id);
      out.push({ kind: 'split', splitId: tx.split_id, parts });
      continue;
    }
    const other = partner.get(tx.id);
    if (!other) {
      out.push({ kind: 'tx', tx });
      continue;
    }
    done.add(other.id);
    const [from, to] = tx.amount < 0 ? [tx, other] : [other, tx];
    out.push({ kind: 'transfer', transfer: { from, to } });
  }
  return out;
}
