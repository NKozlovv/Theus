import { PageHeader } from '@/components/nav/PageHeader';
import { getOrCreateUserBudget } from '@/lib/data/budgets';
import { listCategories, listSubcategoriesForBudget } from '@/lib/data/categories';
import { listTransactions } from '@/lib/data/transactions';
import { buildTrendMonths, categoryMonthlyTrend } from '@/lib/categories/monthlyTrend';
import { monthsWithActivity, rollingYear } from '@/lib/activeMonths';
import { getViewPeriod } from '@/lib/data/viewYear';
import { TrendTable } from '@/components/trends/TrendTable';
import { ExportButton } from '@/components/trends/ExportButton';
import type { Subcategory } from '@/lib/supabase/types';

export const metadata = { title: 'Trends · Theus' };

/**
 * A single calendar year's elapsed months — design_handoff_theus_rehaul
 * README "4. Trends": "eleven columns do not fit a ~860px pane, so the
 * table carries exactly what it needs: category, the elapsed months, and
 * the year total." Past years show all 12 months; the current year shows
 * Jan through the last completed month (workingMonth). The year comes from
 * the picker in the top bar.
 */
export default async function TrendsPage() {
  const budget = await getOrCreateUserBudget();
  const [expenseCats, allSubs, transactions] = await Promise.all([
    listCategories(budget.id, 'expense'),
    listSubcategoriesForBudget(budget.id),
    listTransactions({ budgetId: budget.id }),
  ]);

  const { year, month: endMonth } = await getViewPeriod(new Date(), transactions);
  const visibleCount = endMonth + 1;
  // The average divides by months that have data, not by a flat 12.
  const avgMonths = rollingYear(monthsWithActivity(transactions), year, endMonth).months;

  // Earlier months are fetched but not shown: one as the first visible
  // column's MoM baseline, and as many as the 12-month average needs.
  const months = buildTrendMonths(year, endMonth, Math.max(visibleCount + 1, 12));
  const visibleMonths = months.slice(-visibleCount);

  const subcategoriesById: Record<string, Subcategory[]> = {};
  for (const s of allSubs) {
    if (!subcategoriesById[s.category_id]) subcategoriesById[s.category_id] = [];
    subcategoriesById[s.category_id]!.push(s);
  }

  const allRows = categoryMonthlyTrend({
    categories: expenseCats,
    subcategoriesById,
    transactions,
    fxRate: budget.fx_rate,
    months,
    kind: 'expense',
  });
  // Categories with nothing in the 12 months behind the average just add
  // noise — hide them rather than rendering a row of nothing but dashes.
  // (The last 12 only: a 13th leading month is just the MoM baseline.)
  const rows = allRows.filter((r) => r.values.slice(-12).some((v) => Math.abs(v) > 0.005));

  const first = visibleMonths[0];
  const last = visibleMonths[visibleMonths.length - 1];

  return (
    <>
      <PageHeader
        title="Trends"
        meta={
          first && last
            ? `${first.label} – ${last.label} · which expense categories are running above or below their own 12-month average`
            : undefined
        }
        actions={
          <ExportButton rows={rows} months={months} visibleCount={visibleCount} avgMonths={avgMonths} year={year} />
        }
      />

      <div className="flex flex-wrap items-center gap-4">
        <Legend hue="var(--in)" label="Below average" />
        <Legend hue="rgba(139,149,184,.6)" label="At average" />
        <Legend hue="var(--out)" label="Above average" />
      </div>

      <TrendTable rows={rows} months={months} visibleCount={visibleCount} avgMonths={avgMonths} />
    </>
  );
}

function Legend({ hue, label }: { hue: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink-soft">
      <span className="h-[10px] w-[10px] rounded-full" style={{ background: hue }} />
      {label}
    </span>
  );
}
