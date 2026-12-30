import { fmtEUR } from '@/lib/money';
import { monthName } from '@/lib/date';
import type { YearComparison, YearStats } from '@/lib/yearComparison';

const pct = (rate: number) => `${rate < 0 ? '−' : ''}${Math.abs(Math.round(rate * 100))}%`;

/** From the rounded rates, so it always matches the two figures on screen. */
function pointsDiff(current: number, previous: number): string {
  const d = Math.round(current * 100) - Math.round(previous * 100);
  return `${Math.abs(d)} point${Math.abs(d) === 1 ? '' : 's'} ${d >= 0 ? 'higher' : 'lower'}`;
}

/** "Jan–Nov", or "Jan–Mar, Jun" when there are gaps. */
function monthRange(months: number[]): string {
  const runs: [number, number][] = [];
  for (const m of months) {
    const last = runs[runs.length - 1];
    if (last && last[1] === m - 1) last[1] = m;
    else runs.push([m, m]);
  }
  return runs
    .map(([a, b]) => (a === b ? monthName(a, true) : `${monthName(a, true)}–${monthName(b, true)}`))
    .join(', ');
}

/**
 * This year against last year on the two things worth competing over: how much
 * of the income was kept, and how much was spent. Beside it, every year side
 * by side. See lib/yearComparison.ts for what is compared with what.
 */
export function YearComparisonPanel({
  comparison,
  year,
}: {
  comparison: YearComparison;
  year: number;
}) {
  const { headToHead: h2h, years } = comparison;
  const best = years.reduce<YearStats | null>(
    (b, y) =>
      y.savingsRate !== null && (b?.savingsRate == null || y.savingsRate > b.savingsRate) ? y : b,
    null,
  );
  const maxRate = Math.max(0.01, ...years.map((y) => y.savingsRate ?? 0));

  return (
    <section className="glass flex flex-col gap-5 !rounded-[28px] p-[24px] px-[26px]">
      <div>
        <h2 className="text-[19px] font-bold -tracking-[0.02em] text-ink">Year against year</h2>
        <p className="mt-1 text-[12.5px] font-medium text-ink-mute">
          {h2h
            ? `${year} and ${year - 1} over the same months: ${monthRange(h2h.months)}`
            : `No months to compare with ${year - 1} yet. This fills in once both years have data for the same month.`}
        </p>
      </div>

      <div className={h2h ? 'grid gap-5 lg:grid-cols-2' : 'grid gap-5'}>
        {h2h ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Duel
              label="Savings rate"
              current={h2h.current.savingsRate}
              previous={h2h.previous.savingsRate}
              format={pct}
              diff={pointsDiff}
              higherIsBetter
              year={year}
            />
            <Duel
              label="Spent per month"
              current={h2h.current.avgExpense}
              previous={h2h.previous.avgExpense}
              format={(n) => fmtEUR(n, { decimals: 0 })}
              diff={(a, b) =>
                `${fmtEUR(Math.abs(a - b), { decimals: 0 })} ${a >= b ? 'more' : 'less'}`
              }
              year={year}
            />
          </div>
        ) : null}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] border-collapse text-right text-[13.5px] tabular-nums">
            <thead className="text-[11.5px] text-ink-mute">
              <tr>
                <th className="pb-2 text-left font-semibold">Year</th>
                <th className="pb-2 pl-4 text-left font-semibold">Savings rate</th>
                <th className="pb-2 pl-4 font-semibold">Spent / mo</th>
                <th className="pb-2 pl-4 font-semibold">Saved</th>
              </tr>
            </thead>
            <tbody>
              {years.map((y) => (
                <tr key={y.year} className="border-t border-[rgba(31,39,66,.07)]">
                  <td className="whitespace-nowrap py-[9px] text-left">
                    <span
                      className={
                        y.year === year ? 'font-extrabold text-indigo-dark' : 'font-bold text-ink'
                      }
                    >
                      {y.year}
                    </span>
                    {y.months < 12 ? (
                      <span className="ml-2 text-[11.5px] font-medium text-ink-mute">
                        {y.months} month{y.months === 1 ? '' : 's'}
                      </span>
                    ) : null}
                  </td>
                  <td className="w-[42%] py-[9px] pl-4">
                    <span className="flex items-center gap-2.5">
                      <span className="h-[8px] flex-1 overflow-hidden rounded-full bg-[#eef0f6]">
                        <span
                          className="meter block h-full rounded-full"
                          style={{
                            width: `${(Math.max(0, y.savingsRate ?? 0) / maxRate) * 100}%`,
                            background: y === best ? 'var(--teal)' : 'var(--indigo)',
                          }}
                        />
                      </span>
                      <span className="w-[40px] font-extrabold text-ink">
                        {y.savingsRate === null ? '—' : pct(y.savingsRate)}
                      </span>
                      <span className="w-[30px] text-left text-[11.5px] font-bold text-in">
                        {y === best && years.length > 1 ? 'best' : ''}
                      </span>
                    </span>
                  </td>
                  <td className="py-[9px] pl-4 font-semibold text-ink-soft">
                    {fmtEUR(y.avgExpense, { decimals: 0 })}
                  </td>
                  <td
                    className={`py-[9px] pl-4 font-bold ${y.saved >= 0 ? 'text-in' : 'text-out'}`}
                  >
                    {fmtEUR(y.saved, { decimals: 0 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function Duel({
  label,
  current,
  previous,
  format,
  diff,
  higherIsBetter = false,
  year,
}: {
  label: string;
  current: number | null;
  previous: number | null;
  format: (n: number) => string;
  diff: (current: number, previous: number) => string;
  higherIsBetter?: boolean;
  year: number;
}) {
  const known = current !== null && previous !== null;
  const delta = known ? current - previous : 0;
  // Compare what's displayed: "0 points higher" isn't a win for anyone.
  const tie = !known || format(current) === format(previous);
  const ahead = higherIsBetter ? delta > 0 : delta < 0;

  return (
    <div className="glass-tile flex flex-col justify-between gap-2 !rounded-[20px] p-4 px-[18px]">
      <div className="text-[12.5px] font-semibold text-ink-soft">{label}</div>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="text-[30px] font-extrabold -tracking-[0.035em] tabular-nums text-ink">
          {current === null ? '—' : format(current)}
        </span>
        <span className="text-[13px] font-semibold tabular-nums text-ink-mute">
          {previous === null ? '—' : format(previous)} in {year - 1}
        </span>
      </div>
      <div
        className={`text-[13px] font-bold tabular-nums ${tie ? 'text-ink-mute' : ahead ? 'text-in' : 'text-out'}`}
      >
        {!known
          ? 'No income to compare'
          : tie
            ? `Level with ${year - 1}`
            : `${diff(current, previous)} than ${year - 1}`}
      </div>
    </div>
  );
}
