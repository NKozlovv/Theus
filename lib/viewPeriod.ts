import { activeWorkingMonth } from '@/lib/activeMonths';

/** Session cookie holding the past year picked in the top bar. Absent = follow the latest year. */
export const VIEW_YEAR_COOKIE = 'theus.view-year';

export interface ViewPeriod {
  /** Every year that can be picked, newest first. */
  years: number[];
  year: number;
  /** 0-indexed last month to show: December for a past year, else the last completed month with data. */
  month: number;
  /** True when looking back at a finished year rather than following the latest one. */
  isPast: boolean;
}

/**
 * Which calendar year Overview, Categories, Trends and Forecast show. Years
 * never run into each other: each is its own Jan–Dec, and a new one only takes
 * over once its January has data (lib/activeMonths.ts). `active` is the set
 * from monthsWithActivity(); just its first and latest month is enough.
 */
export function resolveViewPeriod(
  now: Date,
  active: Set<string>,
  requestedYear: number | null,
): ViewPeriod {
  const latest = activeWorkingMonth(now, active);
  let first = latest.year;
  for (const key of active) first = Math.min(first, Number(key.slice(0, 4)));
  const years = Array.from({ length: latest.year - first + 1 }, (_, i) => latest.year - i);

  if (requestedYear !== null && requestedYear < latest.year && years.includes(requestedYear)) {
    return { years, year: requestedYear, month: 11, isPast: true };
  }
  return { years, ...latest, isPast: false };
}

/**
 * The 31 December projections run to. Once a year is complete there is nothing
 * left of it to project, so they move on to the next one.
 */
export function projectionTarget(
  year: number,
  month: number,
): { year: number; monthsAhead: number } {
  return month === 11 ? { year: year + 1, monthsAhead: 12 } : { year, monthsAhead: 11 - month };
}
