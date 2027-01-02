/**
 * Puts the portfolio's market value into account balances.
 *
 * Money moved to the broker sits on its cash account; buying shares with it
 * isn't a transaction, so that balance is "cash at cost". The difference to
 * what it is really worth — shares at market price, minus the net cash spent
 * on them — is returned here as balance adjustments on the broker account,
 * one per day it changes. Adjustments count towards balances and never towards
 * income or spending, so adding these rows to a transaction list is enough for
 * every balance, history and projection to include them.
 *
 * They are for balance maths only: never list, count or store them.
 */

import { netCash, priceOn, sharesDelta, type Lot, type PricePoint } from '@/lib/investing/calc';
import type { Account, Transaction } from '@/lib/supabase/types';

export function portfolioRows(args: {
  /** The EUR cash account the shares are paid from. */
  account: Account;
  lots: Lot[];
  /** Null or empty when prices are unavailable: then each lot's own price is used, as on the Investing page. */
  history: PricePoint[] | null;
}): Transaction[] {
  const { account, lots } = args;
  if (lots.length === 0) return [];
  const byDate = [...lots].sort((a, b) => a.date.localeCompare(b.date));
  const history = args.history?.length
    ? args.history
    : byDate.map((l) => ({ date: l.date, close: l.price }));

  const first = byDate[0]!.date;
  const dates = [...new Set([...byDate.map((l) => l.date), ...history.map((p) => p.date)])]
    .filter((d) => d >= first)
    .sort();

  const rows: Transaction[] = [];
  let shares = 0;
  let paid = 0;
  let next = 0;
  let previous = 0;
  for (const date of dates) {
    while (next < byDate.length && byDate[next]!.date <= date) {
      shares += sharesDelta(byDate[next]!);
      paid += netCash(byDate[next]!);
      next++;
    }
    const gain = shares * priceOn(history, date) - paid;
    if (gain === previous) continue;
    rows.push({
      id: `portfolio-${date}`,
      budget_id: account.budget_id,
      date,
      type: 'adjustment',
      amount: gain - previous,
      currency: 'EUR',
      fx_rate: null,
      category: null,
      subcategory: null,
      trip: null,
      account_id: account.id,
      comment: null,
      created_by: null,
      created_at: '',
      updated_at: '',
    });
    previous = gain;
  }
  return rows;
}
