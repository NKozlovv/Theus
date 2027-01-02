import 'server-only';
import { listLots } from '@/lib/data/investing';
import { findBrokerAccount } from '@/lib/investing/broker';
import { portfolioRows } from '@/lib/investing/valuation';
import { getMarketData } from '@/lib/market';
import type { Account, Transaction } from '@/lib/supabase/types';

/**
 * The rows that bring the broker account up to the portfolio's market value
 * (lib/investing/valuation.ts). Append them to the transactions you compute
 * balances from. Empty without a broker account or lots.
 */
export async function listPortfolioRows(budgetId: string, accounts: Account[]): Promise<Transaction[]> {
  const account = findBrokerAccount(accounts);
  if (!account) return [];
  // A balance page should still load if the investing tables aren't there.
  const lots = await listLots(budgetId).catch(() => []);
  if (lots.length === 0) return [];
  const market = await getMarketData();
  return portfolioRows({ account, lots, history: market?.history ?? null });
}
