import { getOrCreateUserBudget } from '@/lib/data/budgets';
import { listAccounts } from '@/lib/data/accounts';
import { listTransactions } from '@/lib/data/transactions';
import { listPortfolioRows } from '@/lib/data/portfolio';
import { openAccounts } from '@/lib/accounts/closed';
import { projectedBalance } from '@/lib/forecast/projection';
import { BalancePanel } from '@/components/dashboard/BalancePanel';
import { SavingsRatePanel, type SavingsRateMonth } from '@/components/dashboard/SavingsRatePanel';
import { CashFlowPanel } from '@/components/dashboard/CashFlowPanel';
import { SpendingMixPanel } from '@/components/dashboard/SpendingMixPanel';
import { AccountFaceCards, type AccountFaceData } from '@/components/dashboard/AccountFaceCards';
import { monthLong } from '@/lib/dashboard/period';
import { WrappedCard } from '@/components/dashboard/WrappedCard';
import { filledMonths, isWrappedReady } from '@/lib/wrapped/stats';
import { todayInBerlin } from '@/lib/today';
import { YearComparisonPanel } from '@/components/dashboard/YearComparisonPanel';
import { getViewPeriod } from '@/lib/data/viewYear';
import { projectionTarget } from '@/lib/viewPeriod';
import { yearComparison } from '@/lib/yearComparison';
import {
  totalBalanceEUR,
  monthTotalsEUR,
  accountBalanceEURAt,
  accountBalanceNativeAt,
  forecastYear,
  rollingAverages,
  ytdAverages,
  burnRatesEUR,
} from '@/lib/balance';
import { dateToISO, eomDateStr, monthName } from '@/lib/date';

export const metadata = { title: 'Overview · Theus' };

export default async function DashboardPage() {
  const budget = await getOrCreateUserBudget();
  const [accounts, allTx] = await Promise.all([
    listAccounts(budget.id),
    listTransactions({ budgetId: budget.id }),
  ]);

  // Balances include the portfolio at market value; income and spending ignore these rows.
  const balanceTx = [...allTx, ...(await listPortfolioRows(budget.id, accounts))];

  const now = new Date();
  const fxRate = budget.fx_rate;

  // "This month" throughout means the last COMPLETED calendar month
  // (CLAUDE.md §8f) — the budget ring, savings-rate chart, cash-flow YTD
  // totals and spending mix are all anchored here. Account balances and
  // MTD received/spent (§8f exception) stay on the true current date.
  //
  // With a past year picked in the top bar the whole page is about that year:
  // balances are as of its 31 December, and the ring covers all twelve months.
  const { year, month, isPast } = await getViewPeriod(now, allTx);

  function eomBalanceEUR(y: number, m: number): number {
    const date = eomDateStr(y, m);
    return accounts.reduce((s, a) => s + accountBalanceEURAt({ account: a, date, transactions: balanceTx, fxRate }), 0);
  }
  const lastActualBalance = eomBalanceEUR(year, month);
  const balanceEUR = isPast ? lastActualBalance : totalBalanceEUR({ accounts, transactions: balanceTx, fxRate });

  const ytd = ytdAverages({ transactions: allTx, year, endMonth: month, fxRate });
  // "Typical" figures come from the last 12 months, so they carry on over New Year.
  const avg = rollingAverages({ transactions: allTx, year, endMonth: month, fxRate });
  const ringTotals = isPast
    ? { income: ytd.totalIncome, expense: ytd.totalExpense }
    : monthTotalsEUR({ transactions: allTx, year, month, fxRate });

  // Change since the month before, or over the whole of a past year.
  const baseline = isPast || month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 };
  const baselineBalance = eomBalanceEUR(baseline.year, baseline.month);
  const balanceDelta = lastActualBalance - baselineBalance;
  const balancePct = baselineBalance !== 0 ? (balanceDelta / Math.abs(baselineBalance)) * 100 : 0;

  // Cash flow: Jan–Dec of the year shown. Months through the working month
  // are real; the rest are projected at the 12-month average.
  const yearBuckets = forecastYear({ transactions: allTx, year, endMonth: month, fxRate });

  const target = projectionTarget(year, month);
  const outlook = isPast
    ? { label: `Balance 1 Jan ${year}`, balance: baselineBalance }
    : {
        label: `Projected 31 Dec ${target.year}`,
        balance: projectedBalance({
          balanceNow: balanceEUR, avgNet: avg.avgNet, monthsAhead: target.monthsAhead,
          transactions: allTx, fxRate, year, month,
        }),
      };

  const savingsRateMonths: SavingsRateMonth[] = yearBuckets
    .filter((b) => !b.projected && b.income > 0)
    .map((b) => ({ label: b.label, pct: ((b.income - b.expense) / b.income) * 100, net: b.income - b.expense }));

  // Spending mix — average monthly spend per category over the last 12
  // months, same "typical month" framing as the Categories page.
  const catBurnRates = burnRatesEUR({ transactions: allTx, year, endMonth: month, fxRate, kind: 'expense' });
  const catSlices = catBurnRates.map((r) => ({ name: r.name, value: r.avgMonthly }));
  const catTotal = catSlices.reduce((s, c) => s + c.value, 0);

  // Account cards — the 4 biggest by EUR balance (real-time, not
  // workingMonth: a balance is a current-moment figure), ranked fairly
  // across currencies, displayed in each account's own native currency.
  const today = isPast ? eomDateStr(year, 11) : dateToISO(now);
  const accountFaces: AccountFaceData[] = openAccounts(accounts)
    .map((a) => ({
      account: a,
      eur: accountBalanceEURAt({ account: a, date: today, transactions: balanceTx, fxRate }),
      native: accountBalanceNativeAt({
        accountId: a.id,
        date: today,
        openingBalance: a.opening_balance,
        transactions: balanceTx,
      }),
    }))
    .sort((a, b) => b.eur - a.eur)
    .slice(0, 4)
    .map(({ account, native }) => ({
      id: account.id,
      name: account.name,
      currency: account.currency,
      native,
    }));

  // The wrapped card: ready once the shown year is over and December is in;
  // waiting from December until then.
  const berlinToday = todayInBerlin(now);
  const wrappedReady = isWrappedReady(allTx, year, berlinToday);
  const wrappedWaiting = !wrappedReady && berlinToday >= `${year}-12-01`;

  return (
    <>
      {wrappedReady || wrappedWaiting ? (
        <WrappedCard year={year} ready={wrappedReady} filled={filledMonths(allTx, year)} />
      ) : null}

      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1.15fr)] items-stretch gap-5 max-[900px]:grid-cols-1">
        <BalancePanel
          accountCount={openAccounts(accounts).length}
          totalBalance={balanceEUR}
          year={year}
          isPast={isPast}
          delta={balanceDelta}
          deltaPct={balancePct}
          vsLabel={isPast ? `Dec ${year - 1}` : monthName(baseline.month, true)}
          ringSpent={ringTotals.expense}
          ringIncome={ringTotals.income}
          ringLabel={isPast ? String(year) : monthLong(month).toUpperCase()}
          avgSavingsRate={avg.savingsRate}
          outlook={outlook}
          avgNet={avg.avgNet}
          savingsThisYear={ytd.totalNet}
          savingsIncome={ytd.totalIncome}
          savingsExpense={ytd.totalExpense}
        />
        <SavingsRatePanel
          months={savingsRateMonths}
          avgRatePct={avg.savingsRate * 100}
          year={year}
          yearRatePct={ytd.totalIncome > 0 ? (ytd.totalNet / ytd.totalIncome) * 100 : 0}
          savedInYear={ytd.totalNet}
        />
      </div>

      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-5 max-[900px]:grid-cols-1">
        <CashFlowPanel
          months={yearBuckets}
          ytdIncome={ytd.totalIncome}
          ytdExpense={ytd.totalExpense}
          ytdNet={ytd.totalNet}
          year={year}
        />
        <SpendingMixPanel slices={catSlices} total={catTotal} />
      </div>

      <YearComparisonPanel comparison={yearComparison({ transactions: allTx, fxRate, year, month })} year={year} />

      <AccountFaceCards accounts={accountFaces} />
    </>
  );
}
