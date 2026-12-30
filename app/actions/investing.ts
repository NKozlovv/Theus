'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { SavedPlan } from '@/lib/data/investing';
import { isIsoDate, isMoney, isUuid } from '@/lib/validation';
import { fifo, type Lot } from '@/lib/investing/calc';

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

/** The saved-plan blob is a few sliders and up to 3 scenarios; anything bigger is junk. */
const MAX_PLAN_BYTES = 20_000;

/** Shares, price and fee must be real, bounded numbers — `Infinity` survives server-action serialisation. */
function lotNumbersOk(i: { shares: number; price: number; fee: number }): boolean {
  return isMoney(i.shares) && isMoney(i.price) && isMoney(i.fee);
}

function todayISO(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function loadLots(supabase: Supabase, budgetId: string): Promise<Lot[]> {
  const { data, error } = await supabase
    .from('investment_lots')
    .select('id, type, date, shares, price, fee')
    .eq('budget_id', budgetId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((l) => ({
    id: l.id as string,
    type: l.type as Lot['type'],
    date: l.date as string,
    shares: Number(l.shares),
    price: Number(l.price),
    fee: Number(l.fee),
  }));
}

/** Every sale must be covered by shares held on its date — after adds, edits and removals. */
function oversoldError(lots: Lot[]): string | null {
  const bad = fifo(lots).oversold;
  return bad ? `That would sell more shares than you held on ${bad.date}.` : null;
}

export async function addLotAction(input: {
  budget_id: string;
  type: 'buy' | 'open' | 'sell';
  date: string;
  shares: number;
  price: number;
  fee: number;
}): Promise<ActionResult> {
  if (!isUuid(input.budget_id) || !['buy', 'open', 'sell'].includes(input.type) || !lotNumbersOk(input)) {
    return { ok: false, error: 'Invalid entry.' };
  }
  if (!(input.shares > 0)) return { ok: false, error: 'Enter how many shares.' };
  if (!(input.price > 0)) {
    return {
      ok: false,
      error:
        input.type === 'open'
          ? 'Enter your average price per share.'
          : input.type === 'sell'
            ? 'Enter the price you sold at per share.'
            : 'Enter the price you paid per share.',
    };
  }
  if (!Number.isFinite(input.fee) || input.fee < 0) return { ok: false, error: 'Fees can’t be negative.' };
  if (!isIsoDate(input.date) || input.date > todayISO()) return { ok: false, error: 'Date can’t be in the future.' };

  try {
    const supabase = await createClient();
    if (input.type === 'open') {
      const { count, error: cErr } = await supabase
        .from('investment_lots')
        .select('id', { count: 'exact', head: true })
        .eq('budget_id', input.budget_id)
        .eq('type', 'open');
      if (cErr) return { ok: false, error: cErr.message };
      if ((count ?? 0) > 0) {
        return { ok: false, error: 'You already have an opening position. Remove it in History to replace it.' };
      }
    }
    if (input.type === 'sell') {
      const lots = await loadLots(supabase, input.budget_id);
      const bad = oversoldError([...lots, { ...input, id: 'new' }]);
      if (bad) return { ok: false, error: bad };
    }
    const { error } = await supabase.from('investment_lots').insert({
      budget_id: input.budget_id,
      type: input.type,
      date: input.date,
      shares: input.shares,
      price: input.price,
      fee: input.fee,
    });
    if (error?.code === '23514' && input.type === 'sell') {
      return { ok: false, error: 'Selling needs a database update: run docs/investing-sells-migration.sql in Supabase.' };
    }
    if (error) return { ok: false, error: error.message };
    revalidatePath('/investing');
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function updateLotAction(input: {
  budget_id: string;
  id: string;
  date: string;
  shares: number;
  price: number;
  fee: number;
}): Promise<ActionResult> {
  if (!isUuid(input.budget_id) || !isUuid(input.id) || !lotNumbersOk(input)) return { ok: false, error: 'Invalid entry.' };
  if (!(input.shares > 0)) return { ok: false, error: 'Enter how many shares.' };
  if (!(input.price > 0)) return { ok: false, error: 'Enter the price per share.' };
  if (!Number.isFinite(input.fee) || input.fee < 0) return { ok: false, error: 'Fees can’t be negative.' };
  if (!isIsoDate(input.date) || input.date > todayISO()) return { ok: false, error: 'Date can’t be in the future.' };
  try {
    const supabase = await createClient();
    const lots = await loadLots(supabase, input.budget_id);
    const bad = oversoldError(
      lots.map((l) =>
        l.id === input.id ? { ...l, date: input.date, shares: input.shares, price: input.price, fee: input.fee } : l,
      ),
    );
    if (bad) return { ok: false, error: bad };
    const { error } = await supabase
      .from('investment_lots')
      .update({ date: input.date, shares: input.shares, price: input.price, fee: input.fee })
      .eq('budget_id', input.budget_id)
      .eq('id', input.id);
    if (error) return { ok: false, error: error.message };
    revalidatePath('/investing');
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function deleteLotAction(input: { budget_id: string; id: string }): Promise<ActionResult> {
  if (!isUuid(input.budget_id) || !isUuid(input.id)) return { ok: false, error: 'Invalid entry.' };
  try {
    const supabase = await createClient();
    const lots = await loadLots(supabase, input.budget_id);
    const bad = oversoldError(lots.filter((l) => l.id !== input.id));
    if (bad) return { ok: false, error: `${bad} Remove or edit that sale first.` };
    const { error } = await supabase
      .from('investment_lots')
      .delete()
      .eq('budget_id', input.budget_id)
      .eq('id', input.id);
    if (error) return { ok: false, error: error.message };
    revalidatePath('/investing');
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}

export async function savePlanAction(input: { budget_id: string; plan: SavedPlan }): Promise<ActionResult> {
  if (!isUuid(input.budget_id) || typeof input.plan !== 'object' || input.plan === null) {
    return { ok: false, error: 'Invalid plan.' };
  }
  if (JSON.stringify(input.plan).length > MAX_PLAN_BYTES || (input.plan.saved?.length ?? 0) > 3) {
    return { ok: false, error: 'That plan is too large to save.' };
  }
  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from('investment_plans')
      .upsert(
        { budget_id: input.budget_id, plan: input.plan, updated_at: new Date().toISOString() },
        { onConflict: 'budget_id' },
      );
    if (error) return { ok: false, error: error.message };
    // No revalidatePath: the client already holds this state, and a refresh
    // on every slider tick would refetch the price history for nothing.
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unexpected error' };
  }
}
