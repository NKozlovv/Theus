import { redirect } from 'next/navigation';
import { getAuthUser } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getOrCreateUserBudget } from '@/lib/data/budgets';
import { listAccounts } from '@/lib/data/accounts';
import { listCategories, listSubcategories } from '@/lib/data/categories';
import { listTransactions } from '@/lib/data/transactions';
import { listTripDetails } from '@/lib/data/trips';
import { listLots } from '@/lib/data/investing';
import { getMarketData } from '@/lib/market';
import { findBrokerAccount } from '@/lib/investing/broker';
import { isTravelCategory } from '@/lib/transactions/constants';
import { todayInBerlin } from '@/lib/today';
import { isWrappedReady, latestWrappedYear, wrappedStats } from '@/lib/wrapped/stats';
import { WrappedStory } from '@/components/wrapped/WrappedStory';

// Outside the (app) group on purpose: it is a full-screen story, without the nav.

export const metadata = { title: 'Wrapped · Theus' };

export default async function WrappedPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  if (!isSupabaseConfigured() || !(await getAuthUser())) redirect('/login');

  const budget = await getOrCreateUserBudget();
  const [accounts, transactions, categories, tripDetails, lots, market] =
    await Promise.all([
      listAccounts(budget.id),
      listTransactions({ budgetId: budget.id }),
      listCategories(budget.id, 'expense'),
      listTripDetails(budget.id),
      listLots(budget.id),
      getMarketData(),
    ]);

  const today = todayInBerlin();
  const requested = Number((await searchParams).year);
  const year = isWrappedReady(transactions, requested, today)
    ? requested
    : latestWrappedYear(transactions, today);
  if (year === null) redirect('/dashboard');

  const travelSubcategories = await listSubcategories(
    categories.filter((c) => isTravelCategory(c.name)).map((c) => c.id),
  );
  const stats = wrappedStats({
    year,
    accounts,
    transactions,
    travelSubcategories,
    tripDetails,
    lots,
    priceHistory: market?.history ?? null,
    hasBrokerAccount: Boolean(findBrokerAccount(accounts)),
    fxRate: budget.fx_rate,
  });

  return <WrappedStory stats={stats} />;
}
