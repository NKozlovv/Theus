import { getOrCreateUserBudget } from '@/lib/data/budgets';
import { listAccounts } from '@/lib/data/accounts';
import { listTransactions } from '@/lib/data/transactions';
import { accountBalanceEURAt, burnRatesEUR, rollingAverages, totalBalanceEUR } from '@/lib/balance';
import { listPortfolioRows } from '@/lib/data/portfolio';
import { projectedBalance, projectionSeries } from '@/lib/forecast/projection';
import { getViewPeriod } from '@/lib/data/viewYear';
import { projectionTarget } from '@/lib/viewPeriod';
import { dateToISO, monthName } from '@/lib/date';
import { ForecastHero } from '@/components/forecast/ForecastHero';
import { PerCategoryOutlook } from '@/components/forecast/PerCategoryOutlook';
import { CoachInsightCard } from '@/components/forecast/CoachInsightCard';
import { BurnRateTable } from '@/components/forecast/BurnRateTable';

export const metadata = { title: 'Forecast · Theus' };

export default async function ForecastPage() {
  const budget = await getOrCreateUserBudget();
  const [accounts, transactions] = await Promise.all([
    listAccounts(budget.id),
    listTransactions({ budgetId: budget.id }),
  ]);

  // Balances include the portfolio at market value; averages ignore these rows.
  const balanceTx = [...transactions, ...(await listPortfolioRows(budget.id, accounts))];

  const now = new Date();
  // "Average monthly net" / the EOY projection are anchored to the working
  // month (last completed calendar month, CLAUDE.md §8f) — the same basis
  // Overview's own EOY projection uses — so the two screens agree instead
  // of Forecast counting partial current-month activity Overview doesn't.
  // A past year has nothing to forecast: the page shows how it went instead.
  const { year, month, isPast } = await getViewPeriod(now, transactions);

  const avg = rollingAverages({
    transactions,
    year,
    endMonth: month,
    fxRate: budget.fx_rate,
  });

  // Real-time balance, for the one KPI that's a snapshot rather than a
  // monthly summary — §8f's account-balance exception.
  const balanceNow = totalBalanceEUR({ accounts, transactions: balanceTx, fxRate: budget.fx_rate });

  function eomBalanceEUR(y: number, m: number): number {
    const eom = new Date(y, m + 1, 0);
    return accounts.reduce(
      (s, a) => s + accountBalanceEURAt({ account: a, date: dateToISO(eom), transactions: balanceTx, fxRate: budget.fx_rate }),
      0,
    );
  }
  const lastActualBalance = eomBalanceEUR(year, month);
  const target = projectionTarget(year, month);
  const monthsAhead = isPast ? 0 : target.monthsAhead;

  const eoyBalance = isPast
    ? lastActualBalance
    : projectedBalance({
        balanceNow, avgNet: avg.avgNet, monthsAhead,
        transactions, fxRate: budget.fx_rate, year, month,
      });

  const points = projectionSeries({
    accounts,
    transactions: balanceTx,
    fxRate: budget.fx_rate,
    year,
    month,
    pastMonths: 12,
    forwardMonths: monthsAhead,
    // The projected line runs from the last month-end to the year-end figure.
    avgNet: monthsAhead ? (eoyBalance - lastActualBalance) / monthsAhead : 0,
  });

  const expenseBurn = burnRatesEUR({
    transactions,
    year,
    endMonth: month,
    fxRate: budget.fx_rate,
    kind: 'expense',
  });
  const incomeBurn = burnRatesEUR({
    transactions,
    year,
    endMonth: month,
    fxRate: budget.fx_rate,
    kind: 'income',
  });

  return (
    <>
      <ForecastHero
        avgNet={avg.avgNet}
        avgMonths={avg.months}
        year={isPast ? year : target.year}
        isPast={isPast}
        startBalance={isPast ? eomBalanceEUR(year - 1, 11) : balanceNow}
        eoyBalance={eoyBalance}
        points={points}
      />

      <div className={isPast ? 'grid gap-5' : 'grid gap-5 lg:grid-cols-[1fr_1.05fr]'}>
        {isPast ? null : (
        <section className="glass flex flex-col gap-5 !rounded-[34px] p-[24px] px-[26px]">
          <CoachInsightCard
            balanceNow={balanceNow}
            avgNet={avg.avgNet}
            savingsRate={avg.savingsRate}
            now={now}
          />
          <PerCategoryOutlook rows={expenseBurn} limit={5} />
        </section>
        )}

        <section className="glass flex flex-col gap-6 !rounded-[34px] p-[24px] px-[26px]">
          <BurnRateTable
            title="Expense burn rate"
            subtitle={isPast ? `Every expense category in ${year}.` : 'Every expense category, last 12 months.'}
            head="Category"
            rows={expenseBurn}
            monthsElapsed={avg.months}
            monthLabel={monthName(month, true)} totalLabel={isPast ? `${year} total` : undefined}
            emptyMessage="No expense data in these 12 months."
            totalsTone="neg"
          />
          {incomeBurn.length > 0 ? (
            <BurnRateTable
              title="Income sources"
              subtitle="Hidden entirely when no income rows exist."
              head="Source"
              rows={incomeBurn}
              monthsElapsed={avg.months}
              monthLabel={monthName(month, true)} totalLabel={isPast ? `${year} total` : undefined}
              emptyMessage="No income data in these 12 months."
              totalsTone="pos"
            />
          ) : null}
        </section>
      </div>
    </>
  );
}
