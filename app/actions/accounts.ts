'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createTransferAction } from '@/app/actions/transactions';
import { listTransactions } from '@/lib/data/transactions';
import { accountBalanceNativeAt } from '@/lib/balance';
import { todayInBerlin } from '@/lib/today';
import { MAX_LABEL, isCurrency, isMoney, isShortText, isUuid } from '@/lib/validation';
import type { Currency } from '@/lib/supabase/types';

export interface AccountInput {
  budget_id: string;
  name: string;
  currency: Currency;
  opening_balance: number;
  sort_order: number;
}

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

function bumpPaths() {
  revalidatePath('/accounts');
  revalidatePath('/dashboard');
  revalidatePath('/transactions');
}

/**
 * Allow-lists and validates the editable account columns. The patch a caller
 * sends goes straight into `.update()`, so unknown keys (`budget_id`, `id`, …)
 * are dropped rather than trusted.
 */
function sanitizeAccountPatch(
  raw: unknown,
): { ok: true; value: Partial<Omit<AccountInput, 'budget_id'>> } | { ok: false; error: string } {
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'Invalid account.' };
  const r = raw as Record<string, unknown>;
  const has = (k: string) => Object.prototype.hasOwnProperty.call(r, k);
  const out: Partial<Omit<AccountInput, 'budget_id'>> = {};
  if (has('name')) {
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    if (!name || !isShortText(name, MAX_LABEL)) return { ok: false, error: 'Enter a valid account name.' };
    out.name = name;
  }
  if (has('currency')) {
    if (!isCurrency(r.currency)) return { ok: false, error: 'Invalid currency.' };
    out.currency = r.currency;
  }
  if (has('opening_balance')) {
    if (!isMoney(r.opening_balance)) return { ok: false, error: 'Invalid opening balance.' };
    out.opening_balance = r.opening_balance;
  }
  if (has('sort_order')) {
    if (typeof r.sort_order !== 'number' || !Number.isInteger(r.sort_order) || Math.abs(r.sort_order) > 1e6) {
      return { ok: false, error: 'Invalid sort order.' };
    }
    out.sort_order = r.sort_order;
  }
  return { ok: true, value: out };
}

export async function createAccountAction(
  input: AccountInput,
): Promise<ActionResult<{ id: string }>> {
  try {
    if (!isUuid(input?.budget_id)) return { ok: false, error: 'Invalid budget.' };
    const clean = sanitizeAccountPatch(input);
    if (!clean.ok) return clean;
    const { name, currency, opening_balance, sort_order } = clean.value;
    if (name === undefined || currency === undefined) {
      return { ok: false, error: 'Name and currency are required.' };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('accounts')
      .insert({
        budget_id: input.budget_id,
        name,
        currency,
        opening_balance: opening_balance ?? 0,
        sort_order: sort_order ?? 0,
      })
      .select('id')
      .single();
    if (error) return { ok: false, error: error.message };
    bumpPaths();
    return { ok: true, data: { id: data.id as string } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function updateAccountAction(
  id: string,
  patch: Partial<Omit<AccountInput, 'budget_id'>>,
): Promise<ActionResult> {
  try {
    if (!isUuid(id)) return { ok: false, error: 'Invalid account.' };
    const clean = sanitizeAccountPatch(patch);
    if (!clean.ok) return clean;

    const supabase = await createClient();
    const { error } = await supabase.from('accounts').update(clean.value).eq('id', id);
    if (error) return { ok: false, error: error.message };
    bumpPaths();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

const CLOSING_NOT_SET_UP =
  'Closing isn’t set up in the database yet — run docs/accounts-close-migration.sql in Supabase.';

/**
 * Hides an account without touching its history. With `moveToId`, its balance
 * is first moved there (or, if negative, covered from there) as a transfer
 * dated today; without, it keeps whatever it holds.
 */
export async function closeAccountAction(
  id: string,
  choice: { moveToId: string | null; otherAmount: number | null },
): Promise<ActionResult> {
  try {
    const moveToId = choice?.moveToId ?? null;
    const otherAmount = choice?.otherAmount ?? null;
    if (!isUuid(id) || (moveToId !== null && (!isUuid(moveToId) || moveToId === id))) {
      return { ok: false, error: 'Invalid account.' };
    }
    if (otherAmount !== null && !(isMoney(otherAmount) && otherAmount > 0)) {
      return { ok: false, error: 'Invalid amount.' };
    }
    const supabase = await createClient();
    const { data: account, error: accErr } = await supabase.from('accounts').select('*').eq('id', id).maybeSingle();
    if (accErr || !account) return { ok: false, error: 'Account not found.' };
    // Checked before any money moves.
    if (!('closed_on' in account)) return { ok: false, error: CLOSING_NOT_SET_UP };
    if (account.closed_on) return { ok: false, error: 'This account is already closed.' };

    let balance = 0;
    let target: { id: string; currency: Currency } | null = null;
    if (moveToId) {
      const { data } = await supabase
        .from('accounts')
        .select('id, currency, closed_on')
        .eq('id', moveToId)
        .eq('budget_id', account.budget_id as string)
        .maybeSingle();
      if (!data || data.closed_on) return { ok: false, error: 'Pick an open account.' };
      target = data as { id: string; currency: Currency };
      const transactions = await listTransactions({ budgetId: account.budget_id as string, accountId: id });
      balance =
        Math.round(
          accountBalanceNativeAt({
            accountId: id,
            date: '9999-12-31',
            openingBalance: Number(account.opening_balance),
            transactions,
          }) * 100,
        ) / 100;
      if (balance !== 0 && target.currency !== account.currency && otherAmount === null) {
        return { ok: false, error: 'Enter the amount in the other account’s currency.' };
      }
    }

    const today = todayInBerlin();
    const { error } = await supabase.from('accounts').update({ closed_on: today }).eq('id', id);
    if (error) return { ok: false, error: error.message };

    if (target && balance !== 0) {
      const own = Math.abs(balance);
      const other = target.currency === account.currency ? own : otherAmount!;
      // A positive balance leaves this account; a negative one is paid in from the other.
      const [from, to, amount, received] =
        balance > 0 ? [id, target.id, own, other] : [target.id, id, other, own];
      const res = await createTransferAction({
        budget_id: account.budget_id as string,
        date: today,
        from_account_id: from,
        to_account_id: to,
        amount,
        rate: received / amount,
        fee: null,
        comment: `Closing ${account.name as string}`,
      });
      if (!res.ok) {
        await supabase.from('accounts').update({ closed_on: null }).eq('id', id);
        return res;
      }
    }
    bumpPaths();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function reopenAccountAction(id: string): Promise<ActionResult> {
  try {
    if (!isUuid(id)) return { ok: false, error: 'Invalid account.' };
    const supabase = await createClient();
    const { error } = await supabase.from('accounts').update({ closed_on: null }).eq('id', id);
    if (error) return { ok: false, error: error.message };
    bumpPaths();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function deleteAccountAction(id: string): Promise<ActionResult> {
  try {
    if (!isUuid(id)) return { ok: false, error: 'Invalid account.' };
    const supabase = await createClient();

    // Count first so a blocked delete can tell the user exactly how many
    // transactions are in the way, rather than a generic "can't delete."
    const { count } = await supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .eq('account_id', id);
    if (count && count > 0) {
      return {
        ok: false,
        error: `This account still has ${count} transaction${count === 1 ? '' : 's'}. Reassign or delete them first.`,
      };
    }

    const { error } = await supabase.from('accounts').delete().eq('id', id);
    if (error) {
      // FK constraint safety net (e.g. a transaction was added between the
      // count above and this delete) → same friendly message, no count.
      if (error.message.toLowerCase().includes('foreign key')) {
        return {
          ok: false,
          error: 'This account still has transactions. Reassign or delete them first.',
        };
      }
      return { ok: false, error: error.message };
    }
    bumpPaths();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}
