'use client';

import { Icon, Input, Select } from '@/components/ui';
import { TripField } from './TripField';
import { fmtCurrency } from '@/lib/money';
import { isTravelCategory } from '@/lib/transactions/constants';
import { splitRemainder } from '@/lib/transactions/splits';
import type { Category, Currency } from '@/lib/supabase/types';

/** One part as typed — `amount` stays text until it's saved. */
export interface PartDraft {
  key: number;
  category: string;
  subcategory: string;
  trip: string;
  amount: string;
}

let nextKey = 0;
export function newPart(init: Partial<Omit<PartDraft, 'key'>> = {}): PartDraft {
  return { key: nextKey++, category: '', subcategory: '', trip: '', amount: '', ...init };
}

export const isBlankPart = (p: PartDraft) => !p.category && !p.amount.trim();

/** The parts of a split transaction, with a running count of what's still unassigned. */
export function SplitEditor({
  parts,
  onChange,
  total,
  currency,
  categories,
  subcategoriesByCategory,
  mostUsedSubcategory,
  existingTrips,
}: {
  parts: PartDraft[];
  onChange: (next: PartDraft[]) => void;
  /** The whole transaction, positive. 0 while nothing valid is typed yet. */
  total: number;
  currency: Currency;
  categories: Category[];
  subcategoriesByCategory: Record<string, string[]>;
  mostUsedSubcategory: Record<string, string>;
  existingTrips: string[];
}) {
  const patch = (key: number, updates: Partial<PartDraft>) =>
    onChange(parts.map((p) => (p.key === key ? { ...p, ...updates } : p)));
  const rest = splitRemainder(
    total,
    parts.map((p) => ({ amount: Number(p.amount) || 0 })),
  );

  return (
    <div
      data-split
      data-tall={parts.length > 4 ? '' : undefined}
      className="flex flex-col gap-2 rounded-[20px] border border-white/70 bg-white/40 p-3"
    >
      {parts.map((p, i) => {
        const subs = subcategoriesByCategory[p.category] ?? [];
        return (
          <div key={p.key} className="flex flex-col gap-2">
            <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,.9fr)_30px] items-center gap-2">
              <Select
                aria-label={`Part ${i + 1} category`}
                value={p.category}
                onChange={(e) =>
                  patch(p.key, {
                    category: e.target.value,
                    subcategory: mostUsedSubcategory[e.target.value] ?? '',
                    ...(isTravelCategory(e.target.value) ? {} : { trip: '' }),
                  })
                }
              >
                <option value="">Category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select
                aria-label={`Part ${i + 1} subcategory`}
                value={p.subcategory}
                disabled={subs.length === 0}
                onChange={(e) => patch(p.key, { subcategory: e.target.value })}
              >
                <option value="">Subcategory</option>
                {subs.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
              <Input
                aria-label={`Part ${i + 1} amount`}
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={p.amount}
                onChange={(e) => patch(p.key, { amount: e.target.value })}
              />
              <button
                type="button"
                aria-label={`Remove part ${i + 1}`}
                onClick={() => onChange(parts.filter((x) => x.key !== p.key))}
                className="flex h-[30px] w-[30px] items-center justify-center rounded-full text-ink-mute transition-colors hover:bg-white hover:text-out"
              >
                <Icon name="plus" size={14} className="rotate-45" />
              </button>
            </div>
            {isTravelCategory(p.category) ? (
              <TripField
                id={`split-trip-${p.key}`}
                value={p.trip}
                onChange={(trip) => patch(p.key, { trip })}
                suggestions={existingTrips}
              />
            ) : null}
          </div>
        );
      })}

      <div className="flex items-center justify-between gap-3 px-1 pt-1">
        <button
          type="button"
          onClick={() => onChange([...parts, newPart()])}
          className="text-[12.5px] font-semibold text-indigo-dark hover:underline"
        >
          + Add part
        </button>
        <span
          aria-live="polite"
          className={`text-right text-[12.5px] font-bold tabular-nums ${rest < 0 ? 'text-out' : rest > 0 ? 'text-[#a4670e]' : 'text-in'}`}
        >
          {total <= 0
            ? 'Enter the total amount above'
            : rest < 0
              ? `${fmtCurrency(-rest, currency)} more than the total`
              : rest > 0
                ? `${fmtCurrency(rest, currency)} left, stays uncategorised`
                : 'Fully assigned'}
        </span>
      </div>
    </div>
  );
}
