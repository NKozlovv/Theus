'use client';

import { useState, useTransition } from 'react';
import { setViewYearAction } from '@/app/actions/viewYear';
import { Icon } from '@/components/ui';
import { useDismissable } from '@/components/ui/useDismissable';
import { cn } from '@/lib/utils';

/**
 * "{year} ▾" in the top bar. One choice shared by every page that shows a
 * year (Overview, Categories, Trends, Forecast) — see lib/viewPeriod.ts. A
 * past year is tinted, so it's obvious you're not looking at current numbers.
 */
export function YearSelect({ years, selected }: { years: number[]; selected: number }) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const ref = useDismissable<HTMLDivElement>(open, () => setOpen(false));

  function select(y: number) {
    setOpen(false);
    startTransition(() => setViewYearAction(y === years[0] ? null : y));
  }
  const isPast = selected !== years[0];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Year shown: ${selected}`}
        aria-expanded={open}
        disabled={pending}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full border px-[14px] py-[9px] text-[13.5px] font-semibold tabular-nums transition-colors duration-200 disabled:opacity-60',
          isPast
            ? 'border-indigo bg-[rgba(74,92,224,.12)] text-indigo-dark'
            : 'border-white/90 bg-white/70 text-ink hover:bg-white',
        )}
      >
        {selected}
        <Icon name="chevron-down" size={13} className={cn('transition-transform duration-200 ease-theus', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="glass-popover absolute right-0 top-full z-30 mt-2 min-w-[100px] !rounded-[14px] p-1">
          {years.map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => select(y)}
              className={cn(
                'block w-full rounded-[10px] px-3 py-2 text-left text-[13.5px] font-semibold transition-colors',
                y === selected ? 'bg-indigo/[0.12] text-indigo-dark' : 'text-ink-soft hover:bg-white/70 hover:text-ink',
              )}
            >
              {y}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
