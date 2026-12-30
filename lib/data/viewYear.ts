import 'server-only';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { monthsWithActivity } from '@/lib/activeMonths';
import { dateToISO } from '@/lib/date';
import { VIEW_YEAR_COOKIE, resolveViewPeriod, type ViewPeriod } from '@/lib/viewPeriod';
import type { Transaction } from '@/lib/supabase/types';

async function requestedYear(): Promise<number | null> {
  const raw = (await cookies()).get(VIEW_YEAR_COOKIE)?.value;
  return raw && /^\d{4}$/.test(raw) ? Number(raw) : null;
}

/** The period a page should show, from the transactions it has already loaded. */
export async function getViewPeriod(now: Date, transactions: Transaction[]): Promise<ViewPeriod> {
  return resolveViewPeriod(now, monthsWithActivity(transactions), await requestedYear());
}

/**
 * The same answer for the top bar, which has no transactions at hand: two
 * one-row queries for the first and latest month with activity.
 */
export async function getNavViewPeriod(budgetId: string, now: Date): Promise<ViewPeriod> {
  const supabase = await createClient();
  const lastCompletedDay = dateToISO(new Date(now.getFullYear(), now.getMonth(), 0));
  const activity = () =>
    supabase
      .from('transactions')
      .select('type, date')
      .eq('budget_id', budgetId)
      .neq('type', 'adjustment');
  const [first, latest, requested] = await Promise.all([
    activity().order('date', { ascending: true }).limit(1),
    activity().lte('date', lastCompletedDay).order('date', { ascending: false }).limit(1),
    requestedYear(),
  ]);
  const ends = [...(first.data ?? []), ...(latest.data ?? [])] as Array<
    Pick<Transaction, 'type' | 'date'>
  >;
  return resolveViewPeriod(now, monthsWithActivity(ends), requested);
}
