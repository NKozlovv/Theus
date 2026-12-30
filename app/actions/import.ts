'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { getHistoricalRates } from '@/lib/fx';
import { MAX_COMMENT, MAX_LABEL, isIsoDate, isMoney, isShortText, isTxType, isUuid } from '@/lib/validation';
import type { Currency, TxType } from '@/lib/supabase/types';

export interface ImportRowInput {
  date: string;
  type: TxType;
  /** Signed, as it appears on the statement: negative = money left the account. */
  amount: number;
  category: string | null;
  subcategory: string | null;
  comment: string | null;
  /** Expense rows only: money came back, stored as a negative expense. */
  refund?: boolean;
  /** Transfer rows only: the other account. Omitted = plain balance adjustment. */
  counterAccountId?: string | null;
  /** Amount on the other account (positive, its currency). Needed across currencies. */
  counterAmount?: number | null;
}

export type ImportResult = { ok: true; data: { inserted: number } } | { ok: false; error: string };

/** Runtime check — the types above are erased at the network boundary. */
function isValidRow(r: ImportRowInput): boolean {
  if (typeof r !== 'object' || r === null) return false;
  if (!isIsoDate(r.date) || !isTxType(r.type) || !isMoney(r.amount) || r.amount === 0) return false;
  for (const [v, max] of [[r.category, MAX_LABEL], [r.subcategory, MAX_LABEL], [r.comment, MAX_COMMENT]] as const) {
    if (v !== null && !isShortText(v, max)) return false;
  }
  if (r.counterAccountId != null && !isUuid(r.counterAccountId)) return false;
  if (r.counterAmount != null && !(isMoney(r.counterAmount) && r.counterAmount > 0)) return false;
  return true;
}

const TX_BATCH = 250;
/** One statement is a few hundred rows; this also keeps the payload under the server-action body limit. */
const MAX_ROWS = 5000;

/**
 * Insert the rows the user kept on the Sparkasse review screen into one
 * account. The budget and currency come from the account itself (read
 * through RLS), so a row can never land in a budget the caller isn't a
 * member of.
 */
export async function importSparkasseAction(input: {
  accountId: string;
  rows: ImportRowInput[];
}): Promise<ImportResult> {
  try {
    const { accountId, rows } = input;
    if (!isUuid(accountId) || !Array.isArray(rows)) return { ok: false, error: 'Invalid import.' };
    if (rows.length === 0) return { ok: false, error: 'Nothing selected to import.' };
    if (rows.length > MAX_ROWS) return { ok: false, error: `Import at most ${MAX_ROWS} rows at a time.` };

    const bad = rows.findIndex((r) => !isValidRow(r));
    if (bad >= 0) return { ok: false, error: `Row ${bad + 1} needs a valid date and a non-zero amount.` };

    const supabase = await createClient();
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user) return { ok: false, error: 'Not authenticated' };

    const { data: account, error: accErr } = await supabase
      .from('accounts')
      .select('id, budget_id, currency')
      .eq('id', accountId)
      .single();
    if (accErr || !account) return { ok: false, error: 'Account not found.' };
    const { budget_id: budgetId, currency } = account as { budget_id: string; currency: Currency };

    // The other side of each transfer must be a different account in the same budget.
    const counterIds = [...new Set(rows.flatMap((r) => (r.type === 'adjustment' && r.counterAccountId ? [r.counterAccountId] : [])))];
    const counters = new Map<string, Currency>();
    if (counterIds.length > 0) {
      const { data, error } = await supabase
        .from('accounts')
        .select('id, currency')
        .eq('budget_id', budgetId)
        .in('id', counterIds);
      if (error) return { ok: false, error: error.message };
      for (const a of data ?? []) counters.set(a.id as string, a.currency as Currency);
      if (counterIds.some((id) => id === accountId || !counters.has(id))) {
        return { ok: false, error: 'Pick a different account in this budget for each transfer.' };
      }
    }

    const needsRates = currency === 'USD' || [...counters.values()].includes('USD');
    const rateMap = needsRates ? await getHistoricalRates(rows.map((r) => r.date)) : new Map<string, number>();

    // One group per statement row, so both legs of a transfer land in the same insert.
    const groups: Record<string, string | number | null>[][] = [];
    for (const [i, r] of rows.entries()) {
      const counterCurrency =
        r.type === 'adjustment' && r.counterAccountId ? counters.get(r.counterAccountId) : undefined;
      let fx = currency === 'USD' ? (rateMap.get(r.date) ?? null) : null;
      const base = {
        budget_id: budgetId,
        date: r.date,
        type: r.type,
        trip: null,
        comment: r.comment?.trim() || null,
        created_by: userData.user.id,
      };
      const own = {
        ...base,
        // Expense/income store a positive magnitude (direction lives in `type`),
        // refunds a negative expense; adjustments keep the sign — see
        // signedAmount() in lib/money.ts.
        amount:
          r.type === 'adjustment' ? r.amount : r.type === 'expense' && r.refund ? -Math.abs(r.amount) : Math.abs(r.amount),
        currency,
        fx_rate: fx,
        category: r.type === 'adjustment' ? (counterCurrency ? 'Adjustment' : null) : r.category?.trim() || null,
        subcategory: r.type === 'adjustment' ? null : r.subcategory?.trim() || null,
        account_id: accountId,
      };
      if (!counterCurrency) {
        groups.push([own]);
        continue;
      }
      const same = counterCurrency === currency;
      if (!same && !r.counterAmount) {
        return { ok: false, error: `Row ${i + 1}: enter the amount in ${counterCurrency} for the other account.` };
      }
      const counterAmount = same ? Math.abs(r.amount) : r.counterAmount!;
      let counterFx = counterCurrency === 'USD' ? (rateMap.get(r.date) ?? null) : null;
      // Across EUR/USD the two amounts give the real rate — use it, not the market one.
      if (!same && currency === 'USD') fx = counterAmount / Math.abs(r.amount);
      if (!same && counterCurrency === 'USD') counterFx = Math.abs(r.amount) / counterAmount;
      groups.push([
        { ...own, fx_rate: fx },
        {
          ...base,
          amount: r.amount < 0 ? counterAmount : -counterAmount,
          currency: counterCurrency,
          fx_rate: counterFx,
          category: 'Adjustment',
          subcategory: null,
          account_id: r.counterAccountId!,
        },
      ]);
    }

    let inserted = 0;
    let batch: Record<string, string | number | null>[] = [];
    let batchRows = 0;
    for (const [i, group] of groups.entries()) {
      batch.push(...group);
      batchRows += 1;
      if (batch.length < TX_BATCH && i < groups.length - 1) continue;
      const { error } = await supabase.from('transactions').insert(batch);
      if (error) {
        return {
          ok: false,
          error: `Insert failed after ${inserted} of ${groups.length} rows: ${error.message}`,
        };
      }
      inserted += batchRows;
      batch = [];
      batchRows = 0;
    }

    for (const p of ['/dashboard', '/transactions', '/accounts', '/categories', '/trends', '/forecast', '/import']) {
      revalidatePath(p);
    }
    return { ok: true, data: { inserted } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}
