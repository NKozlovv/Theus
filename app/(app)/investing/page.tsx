import { getOrCreateUserBudget } from '@/lib/data/budgets';
import { listLots, getPlan } from '@/lib/data/investing';
import { getMarketData, TRACKED_TICKER } from '@/lib/market';
import { listAccounts } from '@/lib/data/accounts';
import { listTransactions } from '@/lib/data/transactions';
import { accountBalanceNativeAt } from '@/lib/balance';
import { findBrokerAccount } from '@/lib/investing/broker';
import { todayInBerlin } from '@/lib/today';
import { InvestingClient } from '@/components/investing/InvestingClient';

export const metadata = { title: 'Investing · Theus' };

export default async function InvestingPage() {
  const budget = await getOrCreateUserBudget();
  const [lots, plan, market, accounts, transactions] = await Promise.all([
    listLots(budget.id),
    getPlan(budget.id),
    getMarketData(),
    listAccounts(budget.id),
    listTransactions({ budgetId: budget.id }),
  ]);
  const today = todayInBerlin();
  const ib = findBrokerAccount(accounts);
  // Everything moved into (or out of) the IB account on the cash pages.
  const broker = ib
    ? {
        name: ib.name,
        transferred: accountBalanceNativeAt({
          accountId: ib.id,
          date: today,
          openingBalance: ib.opening_balance,
          transactions,
        }),
      }
    : null;
  return (
    <InvestingClient
      budgetId={budget.id}
      ticker={TRACKED_TICKER}
      lots={lots}
      plan={plan}
      market={market}
      today={today}
      broker={broker}
    />
  );
}
