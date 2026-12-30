import { isUncategorised } from '@/lib/transactions/constants';
import type { Transaction } from '@/lib/supabase/types';

/**
 * Split transactions: one purchase divided over several categories.
 *
 * Stored as ordinary transaction rows sharing a `split_id` whose amounts add
 * up to the whole, so balances and category totals need no special-casing.
 * Whatever isn't assigned is its own row without a category — it shows up
 * under the "Uncategorised" filter rather than hiding inside another category.
 */
export interface SplitPart {
  category: string | null;
  subcategory: string | null;
  trip: string | null;
  /** Always positive; the direction comes from the whole transaction. */
  amount: number;
}

const cents = (n: number) => Math.round(n * 100);

/** What's left of `total` after `parts`. Negative = more assigned than there is. */
export function splitRemainder(total: number, parts: Array<Pick<SplitPart, 'amount'>>): number {
  return (cents(Math.abs(total)) - parts.reduce((s, p) => s + cents(p.amount), 0)) / 100;
}

/**
 * Parts plus the unassigned rest, signed like `total` (a refund's parts are
 * negative too). Null when the parts are invalid or exceed the total.
 */
export function completeSplit(total: number, parts: SplitPart[]): SplitPart[] | null {
  if (parts.some((p) => !(cents(p.amount) > 0) || isUncategorised(p.category))) return null;
  const rest = splitRemainder(total, parts);
  if (rest < 0) return null;
  const all =
    rest > 0 ? [...parts, { category: null, subcategory: null, trip: null, amount: rest }] : parts;
  const sign = total < 0 ? -1 : 1;
  return all.map((p) => ({ ...p, amount: (sign * cents(p.amount)) / 100 }));
}

/** split_id → all of its rows: biggest part first, the unassigned rest last. */
export function splitGroups(transactions: Transaction[]): Map<string, Transaction[]> {
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (!t.split_id) continue;
    const g = groups.get(t.split_id);
    if (g) g.push(t);
    else groups.set(t.split_id, [t]);
  }
  for (const g of groups.values()) g.sort(comparePart);
  return groups;
}

function comparePart(a: Transaction, b: Transaction): number {
  const rest = Number(isUncategorised(a.category)) - Number(isUncategorised(b.category));
  return rest || Math.abs(b.amount) - Math.abs(a.amount);
}

export function splitTotal(parts: Transaction[]): number {
  return parts.reduce((s, t) => s + cents(t.amount), 0) / 100;
}

/** How many transactions a person would count: a split is one, however many parts. */
export function countWhole(transactions: Transaction[]): number {
  const splits = new Set<string>();
  let n = 0;
  for (const t of transactions) {
    if (t.split_id) splits.add(t.split_id);
    else n++;
  }
  return n + splits.size;
}

/** One row per split carrying its full amount — e.g. to match against a bank statement. */
export function mergeSplits(transactions: Transaction[]): Transaction[] {
  const groups = splitGroups(transactions);
  const seen = new Set<string>();
  const out: Transaction[] = [];
  for (const t of transactions) {
    if (!t.split_id) {
      out.push(t);
    } else if (!seen.has(t.split_id)) {
      seen.add(t.split_id);
      out.push({ ...t, amount: splitTotal(groups.get(t.split_id)!) });
    }
  }
  return out;
}
