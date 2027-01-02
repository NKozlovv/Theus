'use client';

import type { ReactNode } from 'react';
import { fmtEUR } from '@/lib/money';
import { monthName } from '@/lib/date';
import type { WrappedStats } from '@/lib/wrapped/stats';
import {
  CountUp,
  DARK_GLASS,
  delayed,
  Dot,
  GLASS,
  Grid,
  GROUND,
  INK,
  NAVY,
  Ring,
  SOFT,
  Stacks,
  Stat,
} from './parts';

export interface Slide {
  id: string;
  background: string;
  dark?: boolean;
  /** Bands sweeping off as the slide opens. */
  wipe: string[];
  kicker?: string;
  headline?: string;
  sub?: string;
  deco: ReactNode;
  body: ReactNode;
}

const eur = (n: number) => fmtEUR(n, { decimals: 0 });
const signed = (n: number) => `${n < 0 ? '' : '+'}${eur(n)}`;
const pct = (ratio: number) => `${(ratio * 100).toFixed(1)}%`;
const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
const right = (top: number) => ({ right: 40, top });

const CATEGORY_COLORS = ['#1f2742', '#4a5ce0', '#1fb9a4', '#f2708f', '#f4a545', '#8b5cf6', '#8b95b8'];
const TILT = [-2.5, 1.8, -1.5, 2.5];

export function buildSlides(s: WrappedStats): Slide[] {
  const slides: (Slide | null)[] = [
    cover(s),
    saved(s),
    months(s),
    s.categories.length > 0 ? categories(s) : null,
    s.trips.length > 0 ? trips(s) : null,
    records(s),
    netWorth(s),
    s.previous ? againstPrevious(s, s.previous) : null,
    recap(s),
  ];
  return slides.filter((slide): slide is Slide => slide !== null);
}

function cover(s: WrappedStats): Slide {
  const all = s.monthCount === 12 ? 'All twelve months are in' : `${plural(s.monthCount, 'month')} of entries`;
  return {
    id: 'cover',
    background: GROUND,
    wipe: ['#4a5ce0', '#f2708f', '#1fb9a4'],
    deco: (
      <>
        <Stacks size={320} color="rgba(242,112,143,0.6)" d={0.5} style={{ left: -24, top: 170 }} />
        <Stacks size={280} color="rgba(74,92,224,0.5)" d={0.75} style={{ right: -14, bottom: 100 }} />
        <Ring size={190} color="rgba(31,185,164,0.75)" d={0.95} style={{ right: 150, top: 90 }} />
        <Dot size={74} color="#f4a545" d={1.2} style={{ left: 230, bottom: 120 }} />
      </>
    ),
    body: (
      <div className="flex flex-col items-center text-center">
        <h1 className="sr-only">{s.year} wrapped</h1>
        <div aria-hidden className="flex tabular-nums" style={{ fontSize: 260, lineHeight: 0.95, fontWeight: 800, letterSpacing: '-0.06em' }}>
          {String(s.year).split('').map((ch, i) => (
            <span key={i} className="wr-an wr-drop inline-block" style={delayed(0.55 + i * 0.14)}>
              {ch}
            </span>
          ))}
        </div>
        <div aria-hidden className="flex" style={{ fontSize: 128, lineHeight: 1.1, fontWeight: 800, letterSpacing: '-0.04em', color: '#3a49c4' }}>
          {'wrapped.'.split('').map((ch, i) => (
            <span key={i} className="wr-an wr-pop inline-block" style={delayed(1.25 + i * 0.07)}>
              {ch}
            </span>
          ))}
        </div>
        <p className="wr-an wr-rise" style={delayed(2, { marginTop: 24, fontSize: 20, fontWeight: 600, color: SOFT })}>
          {all}. Here is what your money did.
        </p>
      </div>
    ),
  };
}

function saved(s: WrappedStats): Slide {
  const kept = s.saved >= 0;
  return {
    id: 'saved',
    background: NAVY,
    dark: true,
    wipe: ['#f2708f', '#f4a545', '#5fe0cb'],
    kicker: 'The number that matters',
    headline: kept ? 'You kept' : 'You spent more than you earned, by',
    deco: (
      <>
        <Stacks size={340} color="rgba(95,224,203,0.3)" d={0.9} style={{ right: 30, top: 100 }} />
        <Dot size={60} color="#f4a545" d={1.3} style={{ right: 330, top: 120 }} />
      </>
    ),
    body: (
      <>
        <div className="tabular-nums" style={{ fontSize: 176, lineHeight: 1, fontWeight: 800, color: kept ? '#5fe0cb' : '#f2708f' }}>
          <CountUp target={Math.abs(s.saved)} delay={0.9} format={eur} />
        </div>
        {s.savingsRate !== null && kept ? (
          <div className="wr-an wr-rise" style={delayed(2.2, { marginTop: 12, fontSize: 28, fontWeight: 600 })}>
            That is <b style={{ color: '#5fe0cb' }}>{pct(s.savingsRate)}</b> of everything you earned.
          </div>
        ) : null}
        <div style={{ marginTop: 44 }}>
          <Grid columns={3}>
            <Stat dark d={2.4} label="Came in" value={eur(s.income)} note={`${eur(s.avgIncome)} a month on average`} />
            <Stat dark d={2.55} label="Went out" value={eur(s.expense)} note={`${eur(s.avgExpense)} a month on average`} />
            <Stat
              dark
              d={2.7}
              label={kept ? 'Per day, you kept' : 'Per day, you overspent'}
              value={fmtEUR(Math.abs(s.savedPerDay))}
              note="Every day of the year"
            />
          </Grid>
        </div>
      </>
    ),
  };
}

function months(s: WrappedStats): Slide {
  const active = s.months.filter((m) => m.hasData);
  const over = active.filter((m) => m.net < 0);
  const best = s.records.bestMonth;
  const up = Math.max(0, ...active.map((m) => m.net));
  const down = Math.max(0, ...active.map((m) => -m.net));
  const unit = up + down > 0 ? 270 / (up + down) : 0;
  const upHeight = up * unit + 28;
  const downHeight = down * unit + 28;

  const headline =
    over.length === 0
      ? active.length === 12
        ? 'Every month in the green'
        : `All ${plural(active.length, 'month')} in the green`
      : `${plural(active.length - over.length, 'month')} in the green`;
  const parts: string[] = [];
  if (best && best.net > 0) parts.push(`${monthName(best.month)} was your best, with ${eur(best.net)} put aside.`);
  if (over.length === 1) parts.push(`Only ${monthName(over[0]!.month)} went over, by ${eur(-over[0]!.net)}.`);
  else if (over.length > 1) parts.push(`${over.length} months went over.`);

  return {
    id: 'months',
    background: GROUND,
    wipe: ['#1f2742', '#4a5ce0', '#1fb9a4'],
    kicker: 'Month by month',
    headline,
    sub: parts.join(' '),
    deco: (
      <>
        <Stacks size={200} color="rgba(31,185,164,0.5)" d={0.6} style={right(64)} />
        <Dot size={56} color="#f2708f" d={1.1} style={{ right: 240, top: 110 }} />
      </>
    ),
    body: (
      <div className="wr-an wr-rise" style={delayed(0.8, { ...GLASS, borderRadius: 34, padding: '22px 30px 18px' })}>
        <Grid columns={12} gap={14}>
          {s.months.map((m, i) => {
            const d = 1 + i * 0.11;
            const color = m.net < 0 ? '#d94a6f' : best?.month === m.month ? '#0b7a6a' : '#1fb9a4';
            const label = (
              <span className="wr-an wr-pop whitespace-nowrap tabular-nums" style={delayed(d + 0.4, { fontSize: 13, fontWeight: 700, margin: '6px 0', color: m.net < 0 ? '#a82a50' : INK })}>
                {eur(m.net)}
              </span>
            );
            const bar = (
              <span
                className="wr-an wr-growy"
                style={delayed(d, {
                  width: '100%',
                  height: Math.abs(m.net) * unit,
                  borderRadius: m.net < 0 ? '3px 3px 12px 12px' : '12px 12px 3px 3px',
                  background: color,
                  transformOrigin: m.net < 0 ? 'top' : 'bottom',
                })}
              />
            );
            return (
              <div key={m.month} className="flex flex-col">
                <div className="flex flex-col items-center justify-end" style={{ height: upHeight }}>
                  {m.hasData && m.net >= 0 ? (
                    <>
                      {label}
                      {bar}
                    </>
                  ) : null}
                </div>
                <div className="flex flex-col items-center" style={{ height: down > 0 ? downHeight : 6, borderTop: '2px solid rgba(21,26,45,0.25)' }}>
                  {m.hasData && m.net < 0 ? (
                    <>
                      {bar}
                      {label}
                    </>
                  ) : null}
                </div>
                <div className="text-center" style={{ fontSize: 14, fontWeight: 600, color: SOFT }}>
                  {monthName(m.month, true)}
                </div>
              </div>
            );
          })}
        </Grid>
      </div>
    ),
  };
}

function categories(s: WrappedStats): Slide {
  const [first, second] = s.categories;
  const max = Math.max(...s.categories.map((c) => c.amount));
  return {
    id: 'categories',
    background: 'linear-gradient(150deg,#ffe4c7 0%,#ffd6e4 55%,#e9d4fb 100%)',
    wipe: ['#f4a545', '#f2708f', '#8b5cf6'],
    kicker: 'Where it went',
    headline: `${first!.name} came first`,
    sub: `Of ${eur(s.expense)} spent, refunds already taken off.${second ? ` ${second.name} was next, at ${Math.round(second.share * 100)}%.` : ''}`,
    deco: (
      <>
        <Stacks size={200} color="rgba(74,92,224,0.42)" d={0.6} style={right(60)} />
        <Ring size={130} width={18} color="rgba(242,112,143,0.6)" d={0.9} style={{ right: 270, top: 90 }} />
      </>
    ),
    body: (
      <div className="wr-an wr-rise flex flex-col" style={delayed(0.8, { ...GLASS, borderRadius: 34, padding: '30px 34px', gap: 18 })}>
        {s.categories.map((c, i) => {
          const d = 1.1 + i * 0.14;
          return (
            <div key={c.name} className="wr-an wr-slide flex items-center" style={delayed(d, { gap: 18 })}>
              <span className="truncate" style={{ width: 180, fontSize: 17, fontWeight: 700 }}>
                {c.name}
              </span>
              <span className="flex flex-1">
                <span
                  className="wr-an wr-growx"
                  style={delayed(d + 0.25, { width: `${(c.amount / max) * 100}%`, height: 26, borderRadius: 99, background: CATEGORY_COLORS[i] })}
                />
              </span>
              <span className="text-right tabular-nums" style={{ width: 110, fontSize: 18, fontWeight: 800 }}>
                {eur(c.amount)}
              </span>
              <span className="text-right" style={{ width: 46, fontSize: 15, color: SOFT }}>
                {Math.round(c.share * 100)}%
              </span>
            </div>
          );
        })}
      </div>
    ),
  };
}

function trips(s: WrappedStats): Slide {
  const shown = s.trips.slice(0, 4);
  const cheapest = [...s.trips].sort((a, b) => a.perPersonDay - b.perPersonDay)[0]!;
  const notes: string[] = [];
  if (s.trips.length > 1) notes.push(`${cheapest.name} was your best value day for day.`);
  if (s.trips.length > shown.length) notes.push(`Plus ${plural(s.trips.length - shown.length, 'smaller trip')}.`);
  if (s.untaggedTravel > 0) notes.push(`Another ${eur(s.untaggedTravel)} of travel had no trip tag.`);
  if (s.tripDaysEstimated) notes.push('Some trip lengths are guessed from payment dates; set them on the Trips page.');
  return {
    id: 'trips',
    background: '#3a49c4',
    dark: true,
    wipe: ['#f4a545', '#5fe0cb', '#1f2742'],
    kicker: 'Out of office',
    headline: `${plural(s.trips.length, 'trip')}, ${plural(s.tripDays, 'day')} away`,
    deco: (
      <>
        <Stacks size={220} color="rgba(255,255,255,0.3)" d={0.6} style={right(60)} />
        <Dot size={80} color="#f4a545" d={1.1} style={{ right: 300, top: 90 }} />
        <Ring size={220} color="rgba(95,224,203,0.55)" d={0.9} style={{ left: 520, bottom: -110 }} />
      </>
    ),
    body: (
      <>
        <Grid columns={4}>
          {shown.map((t, i) => (
            <div
              key={t.name}
              className="wr-an wr-flip flex flex-col"
              style={delayed(0.9 + i * 0.25, { background: '#ffffff', color: INK, borderRadius: 28, padding: 24, minWidth: 0, transform: `rotate(${TILT[i]}deg)` })}
            >
              <div className="truncate" style={{ fontSize: 24, fontWeight: 800 }}>
                {t.name}
              </div>
              <div style={{ fontSize: 14, color: SOFT, marginTop: 4 }}>
                {plural(t.days, 'day')} · {t.travelers === 1 ? '1 person' : `${t.travelers} people`}
              </div>
              <div style={{ borderTop: '2px dashed #c3c8da', margin: '20px 0' }} />
              <div className="tabular-nums" style={{ fontSize: 38, fontWeight: 800, letterSpacing: '-0.02em' }}>
                {eur(t.total)}
              </div>
              <div style={{ marginTop: 14, fontSize: 14, color: SOFT }}>{eur(t.perPersonDay)} per person per day</div>
            </div>
          ))}
        </Grid>
        <div className="wr-an wr-rise" style={delayed(2.4, { marginTop: 26, fontSize: 18, color: '#e4e7ff' })}>
          {notes.join(' ')}
        </div>
      </>
    ),
  };
}

function records(s: WrappedStats): Slide {
  const r = s.records;
  const month = (m: number | undefined) => (m === undefined ? '—' : monthName(m));
  return {
    id: 'records',
    background: 'linear-gradient(150deg,#c9f0ea 0%,#cfe0ff 55%,#e9d4fb 100%)',
    wipe: ['#1fb9a4', '#3da3ef', '#8b5cf6'],
    kicker: 'For the record books',
    headline: `${plural(r.entries, 'entry').replace(/entrys$/, 'entries')}, a few that stand out`,
    deco: (
      <>
        <Stacks size={200} color="rgba(139,92,246,0.42)" d={0.6} style={right(60)} />
        <Dot size={64} color="#1fb9a4" d={1.1} style={{ right: 250, top: 100 }} />
      </>
    ),
    body: (
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.05fr) minmax(0,1fr)', gap: 18 }}>
        <div className="wr-an wr-rise flex flex-col" style={delayed(0.9, { ...GLASS, borderRadius: 28, padding: '18px 26px 8px' })}>
          <div style={{ fontSize: 14, fontWeight: 700, color: SOFT }}>
            {r.biggest.length > 1 ? 'Biggest single purchases' : 'Biggest single purchase'}
          </div>
          {r.biggest.map((p, i) => (
            <div
              key={i}
              className="wr-an wr-slide flex items-center"
              style={delayed(1.2 + i * 0.16, { flex: 1, minHeight: 62, gap: 16, borderBottom: i < r.biggest.length - 1 ? '1px solid rgba(21,26,45,0.14)' : undefined })}
            >
              <span
                className="flex shrink-0 items-center justify-center rounded-full"
                style={{ width: 34, height: 34, fontSize: 15, fontWeight: 800, background: i === 0 ? INK : 'rgba(21,26,45,0.08)', color: i === 0 ? '#ffffff' : INK }}
              >
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate" style={{ fontSize: 18, fontWeight: 700 }}>
                  {p.label}
                </span>
                <span className="block" style={{ fontSize: 14, color: SOFT }}>
                  {p.times > 1 ? `Recurring, ${p.times} times` : monthName(p.month)}
                </span>
              </span>
              <span className="tabular-nums" style={{ fontSize: 24, fontWeight: 800 }}>
                {eur(p.amount)}
              </span>
            </div>
          ))}
        </div>
        <Grid columns={2}>
        <Stat compact d={1} label="Best saving month" value={month(r.bestMonth?.month)} note={r.bestMonth ? `${eur(r.bestMonth.net)} kept` : ''} />
        <Stat compact d={1.22} label="Priciest month" value={month(r.priciestMonth?.month)} note={r.priciestMonth ? `${eur(r.priciestMonth.expense)} spent` : ''} />
        <Stat compact d={1.44} label="Quietest month" value={month(r.quietestMonth?.month)} note={r.quietestMonth ? `${eur(r.quietestMonth.expense)} spent` : ''} />
        <Stat compact
          d={1.66}
          label="Most visited category"
          value={r.topCategory?.name ?? '—'}
          note={r.topCategory ? `${r.topCategory.count} entries, about ${Math.max(1, Math.round(r.topCategory.count / (s.monthCount * 4.35)))} a week` : ''}
        />
        <div style={{ gridColumn: 'span 2', display: 'grid' }}>
          <Stat compact d={1.88} label="Money that came back" value={eur(r.refunds)} note="Refunds across the year" />
        </div>
        </Grid>
      </div>
    ),
  };
}

function netWorth(s: WrappedStats): Slide {
  const n = s.netWorth;
  const change = n.end - n.start;
  const min = Math.min(...n.points);
  const span = Math.max(...n.points) - min || 1;
  const points = n.points.map((v, i) => ({ x: 20 + i * 94, y: 195 - ((v - min) / span) * 175 }));
  const line = points.map((p) => `${p.x},${p.y.toFixed(0)}`).join(' ');
  const showOther = Math.abs(n.other) >= 1;
  return {
    id: 'net-worth',
    background: NAVY,
    dark: true,
    wipe: ['#5fe0cb', '#4a5ce0', '#f2708f'],
    kicker: 'Where you stand',
    headline: change >= 0 ? `You are ${eur(change)} richer than in January` : `You are ${eur(-change)} lighter than in January`,
    sub: n.invested === null ? 'Investments are left out: share prices are unavailable right now.' : undefined,
    deco: (
      <>
        <Stacks size={190} color="rgba(95,224,203,0.35)" d={0.6} style={{ right: 36, top: 56 }} />
        <Dot size={46} color="#f2708f" d={1.2} style={{ right: 240, top: 100 }} />
      </>
    ),
    body: (
      <>
        <div className="wr-an wr-fade flex justify-between" style={delayed(0.9, { fontSize: 16, color: '#c9cfe6' })}>
          <span>
            1 January · <b style={{ color: '#ffffff' }}>{eur(n.start)}</b>
          </span>
          <span>
            31 December · <b style={{ color: '#ffffff' }}>{eur(n.end)}</b>
          </span>
        </div>
        <svg role="img" aria-label={`Balance from ${eur(n.start)} to ${eur(n.end)}`} viewBox="0 0 1168 210" width="100%" height={210}>
          <polygon className="wr-an wr-fade" style={delayed(2)} points={`20,205 ${line} 1148,205`} fill="#5fe0cb" fillOpacity={0.14} />
          <polyline className="wr-an wr-draw" style={delayed(1)} pathLength={1} strokeDasharray={1} points={line} fill="none" stroke="#5fe0cb" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={points[0]!.x} cy={points[0]!.y} r={8} fill="#ffffff" />
          <circle className="wr-an wr-pop" style={delayed(2.8, { transformBox: 'fill-box', transformOrigin: 'center' })} cx={points[12]!.x} cy={points[12]!.y} r={8} fill="#ffffff" />
        </svg>
        <div style={{ marginTop: 20 }}>
          <Grid columns={showOther ? 3 : 2}>
            <Stat dark d={2.6} label="From what you saved" value={signed(n.saved)} note="Income minus spending" />
            <Stat dark d={2.85} label="From investments" value={n.invested === null ? '—' : signed(n.invested)} note="Market gains after fees" />
            {showOther ? <Stat dark d={3.1} label="Everything else" value={signed(n.other)} note="Exchange rates and balance corrections" /> : null}
          </Grid>
        </div>
      </>
    ),
  };
}

function againstPrevious(s: WrappedStats, p: NonNullable<WrappedStats['previous']>): Slide {
  const { current, previous } = p;
  const change = (now: number, before: number) => {
    if (before <= 0) return '—';
    const r = now / before - 1;
    return `${r < 0 ? '−' : '+'}${Math.abs(r * 100).toFixed(1)}%`;
  };
  const points =
    current.savingsRate !== null && previous.savingsRate !== null
      ? (current.savingsRate - previous.savingsRate) * 100
      : null;
  const cards = [
    {
      label: 'Savings rate',
      big: points === null ? '—' : `${points < 0 ? '−' : '+'}${Math.abs(points).toFixed(1)} pts`,
      now: current.savingsRate ?? 0,
      before: previous.savingsRate ?? 0,
      format: pct,
    },
    { label: 'Income', big: change(current.income, previous.income), now: current.income, before: previous.income, format: eur },
    { label: 'Spending', big: change(current.expense, previous.expense), now: current.expense, before: previous.expense, format: eur },
  ];
  const diff = current.saved - previous.saved;
  const months = p.months === 12 ? 'Twelve months against the same twelve.' : `Compared over the ${plural(p.months, 'month')} both years have.`;
  return {
    id: 'against',
    background: GROUND,
    wipe: ['#4a5ce0', '#1fb9a4', '#f2708f'],
    kicker: `${s.year} against ${s.year - 1}`,
    headline: `You earned ${current.income >= previous.income ? 'more' : 'less'} and spent ${current.expense > previous.expense ? 'more' : 'less'}`,
    sub: `${months} You saved ${eur(Math.abs(diff))} ${diff >= 0 ? 'more' : 'less'} than the year before.`,
    deco: (
      <>
        <Stacks size={200} color="rgba(242,112,143,0.5)" d={0.6} style={right(60)} />
        <Ring size={150} width={20} color="rgba(31,185,164,0.65)" d={0.9} style={{ left: 560, bottom: -70 }} />
      </>
    ),
    body: (
      <Grid columns={3}>
        {cards.map((c, i) => {
          const max = Math.max(Math.abs(c.now), Math.abs(c.before)) || 1;
          const bar = (year: number, value: number, color: string, d: number) => (
            <div className="flex items-center" style={{ gap: 12, marginTop: 12 }}>
              <span style={{ width: 40, fontSize: 14, color: SOFT }}>{year}</span>
              <span className="flex flex-1">
                <span className="wr-an wr-growx" style={delayed(d, { width: `${(Math.max(0, value) / max) * 100}%`, height: 22, borderRadius: 99, background: color })} />
              </span>
              <span className="text-right tabular-nums" style={{ width: 84, fontSize: 16, fontWeight: 800 }}>
                {c.format(value)}
              </span>
            </div>
          );
          return (
            <div key={c.label} className="wr-an wr-flip" style={delayed(0.9 + i * 0.25, { ...GLASS, borderRadius: 28, padding: 26 })}>
              <div style={{ fontSize: 15, fontWeight: 700, color: SOFT }}>{c.label}</div>
              <div style={{ marginTop: 6, fontSize: 40, fontWeight: 800, letterSpacing: '-0.02em' }}>{c.big}</div>
              <div style={{ marginTop: 14 }}>
                {bar(s.year - 1, c.before, '#8b95b8', 1.7)}
                {bar(s.year, c.now, '#4a5ce0', 2)}
              </div>
            </div>
          );
        })}
      </Grid>
    ),
  };
}

function recap(s: WrappedStats): Slide {
  const best = s.records.bestMonth;
  const top = s.categories[0];
  const lines: [string, string][] = [
    [s.saved >= 0 ? 'Saved' : 'Overspent', eur(Math.abs(s.saved))],
    ['Income / spending', `${eur(s.income)} / ${eur(s.expense)}`],
  ];
  if (best) lines.push(['Best month', `${monthName(best.month)}, ${eur(best.net)}`]);
  if (top) lines.push(['Top category', `${top.name}, ${eur(top.amount)}`]);
  if (s.trips.length > 0) lines.push(['Trips', `${plural(s.trips.length, 'trip')}, ${plural(s.tripDays, 'day')}`]);
  lines.push(['Balance on 31 December', eur(s.netWorth.end)]);

  return {
    id: 'recap',
    background: GROUND,
    wipe: ['#1f2742', '#f2708f', '#f4a545'],
    kicker: 'One card to keep',
    headline: 'That was your year',
    deco: (
      <>
        <Stacks size={240} color="rgba(242,112,143,0.6)" d={0.6} style={{ left: 10, top: 290 }} />
        <Stacks size={240} color="rgba(31,185,164,0.6)" d={0.8} style={{ right: 10, top: 220 }} />
        <Dot size={70} color="#f4a545" d={1.2} style={{ left: 170, bottom: 140 }} />
        <Ring size={120} width={18} color="rgba(74,92,224,0.6)" d={1.4} style={{ right: 190, bottom: 90 }} />
      </>
    ),
    body: (
      <div
        className="wr-an wr-drop self-center"
        style={delayed(0.8, { width: 760, background: NAVY, color: '#ffffff', borderRadius: 34, padding: '30px 44px', boxShadow: '0 34px 70px -24px rgba(31,39,66,0.55)' })}
      >
        <div className="flex items-end justify-between">
          <div style={{ fontSize: 40, lineHeight: 1, fontWeight: 800, letterSpacing: '-0.02em' }}>{s.year}, in short.</div>
          {s.savingsRate !== null ? (
            <div className="tabular-nums" style={{ fontSize: 52, lineHeight: 1, fontWeight: 800, color: s.saved >= 0 ? '#5fe0cb' : '#f2708f' }}>
              <CountUp target={s.savingsRate * 100} delay={1.3} format={(n) => `${n.toFixed(1)}%`} />
            </div>
          ) : null}
        </div>
        <div style={{ marginTop: 14 }}>
          {lines.map(([label, value], i) => (
            <div key={label} className="wr-an wr-slide flex justify-between" style={delayed(1.5 + i * 0.14, { gap: 20, padding: '13px 0', borderBottom: DARK_GLASS.border, fontSize: 18 })}>
              <span style={{ color: '#c9cfe6' }}>{label}</span>
              <span className="truncate tabular-nums" style={{ fontWeight: 800 }}>
                {value}
              </span>
            </div>
          ))}
        </div>
      </div>
    ),
  };
}
