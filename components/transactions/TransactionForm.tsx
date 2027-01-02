'use client';

import { useState, type FormEvent } from 'react';
import { Button, Field, Input, Select } from '@/components/ui';
import { TripField } from './TripField';
import { SplitEditor, isBlankPart, newPart, type PartDraft } from './SplitEditor';
import { splitRemainder, type SplitPart } from '@/lib/transactions/splits';
import { openAccounts } from '@/lib/accounts/closed';
import { pickDefaultAccount } from '@/lib/accounts/defaultAccount';
import { isTravelCategory } from '@/lib/transactions/constants';
import type { Account, Category, Currency, TxType } from '@/lib/supabase/types';
import type { TxInput, TransferInput } from '@/app/actions/transactions';

export interface FormDefaults {
  date?: string;
  type?: TxType;
  amount?: number;
  currency?: Currency;
  account_id?: string | null;
  category?: string | null;
  subcategory?: string | null;
  trip?: string | null;
  comment?: string | null;
  /** Existing parts when editing a split transaction; `amount` is then the whole. */
  parts?: SplitPart[];
}

export function TransactionForm({
  budgetId,
  accounts,
  expenseCats,
  incomeCats,
  subcategoriesByCategory = {},
  mostUsedSubcategory = {},
  existingTrips = [],
  defaults,
  submitLabel,
  onSubmit,
  onTransfer,
  onCancel,
}: {
  budgetId: string;
  accounts: Account[];
  expenseCats: Category[];
  incomeCats: Category[];
  /** Category name → its subcategory names. */
  subcategoriesByCategory?: Record<string, string[]>;
  /** Category name → most-frequently-used subcategory name. */
  mostUsedSubcategory?: Record<string, string>;
  /** Previously-used trip names, for the Trip field's autocomplete. */
  existingTrips?: string[];
  defaults?: FormDefaults;
  submitLabel: string;
  /** `parts` is empty for a transaction that isn't split. */
  onSubmit: (input: TxInput, parts: SplitPart[]) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** When given, the Adjustment type gains a "To account" field and saves as a transfer (new transactions only). */
  onTransfer?: (input: TransferInput) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCancel: () => void;
}) {
  // A closed account is only offered on an entry that is already on it.
  const choices = openAccounts(accounts, defaults?.account_id);
  const todayISO = new Date().toISOString().slice(0, 10);
  const [date, setDate] = useState(defaults?.date ?? todayISO);
  // "Refund" is a UI-only kind: it's stored as a negative expense, so it
  // nets off the category (and trip) it's booked against everywhere.
  const defaultIsRefund = defaults?.type === 'expense' && (defaults?.amount ?? 0) < 0;
  const [kind, setKind] = useState<TxType | 'refund'>(defaultIsRefund ? 'refund' : (defaults?.type ?? 'expense'));
  const type: TxType = kind === 'refund' ? 'expense' : kind;
  const [accountId, setAccountId] = useState<string>(
    defaults?.account_id ?? pickDefaultAccount(choices)?.id ?? '',
  );
  const [category, setCategory] = useState<string>(defaults?.category ?? '');
  const [subcategory, setSubcategory] = useState<string>(defaults?.subcategory ?? '');
  const [trip, setTrip] = useState<string>(defaults?.trip ?? '');
  const [amount, setAmount] = useState<string>(
    (defaultIsRefund ? Math.abs(defaults?.amount ?? 0) : defaults?.amount)?.toString() ?? '',
  );
  const [comment, setComment] = useState<string>(defaults?.comment ?? '');
  // null = not split.
  const [parts, setParts] = useState<PartDraft[] | null>(
    defaults?.parts
      ? defaults.parts.map((p) =>
          newPart({
            category: p.category ?? '',
            subcategory: p.subcategory ?? '',
            trip: p.trip ?? '',
            amount: Math.abs(p.amount).toString(),
          }),
        )
      : null,
  );
  const [toAccountId, setToAccountId] = useState('');
  const [rate, setRate] = useState('');
  const [fee, setFee] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const account = accounts.find((a) => a.id === accountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);
  const currency: Currency = (defaults?.currency ?? account?.currency ?? 'EUR') as Currency;
  const isAdjustment = type === 'adjustment';
  const transferEnabled = isAdjustment && !!onTransfer;
  const isTransfer = transferEnabled && !!toAccount;
  const crossCurrency = isTransfer && !!account && account.currency !== toAccount?.currency;
  const cats = type === 'income' ? incomeCats : type === 'expense' ? expenseCats : [];

  function handleTypeChange(next: TxType | 'refund') {
    setKind(next);
    // Expense and income categories are different lists, and adjustments
    // have none — a stale pick from the previous type would be invalid.
    // Expense ↔ refund share a list, so the pick survives that switch.
    if ((next === 'refund' ? 'expense' : next) === type) return;
    setCategory('');
    setSubcategory('');
    setTrip('');
    setParts(null);
  }

  function startSplit() {
    setParts([newPart({ category, subcategory, trip }), newPart()]);
  }

  /** Back to one category: the first part's, so undoing a split loses nothing. */
  function stopSplit() {
    const first = parts?.find((p) => p.category);
    setCategory(first?.category ?? '');
    setSubcategory(first?.subcategory ?? '');
    setTrip(first?.trip ?? '');
    setParts(null);
  }
  const subcatOptions = subcategoriesByCategory[category] ?? [];
  const isTravel = isTravelCategory(category);

  function handleCategoryChange(nextCategory: string) {
    setCategory(nextCategory);
    setSubcategory(mostUsedSubcategory[nextCategory] ?? '');
    // A trip tag only makes sense on a Travel transaction — losing the
    // category loses the tag (also re-enforced server-side, see
    // lib/transactions/constants.ts's enforceTripRule).
    if (!isTravelCategory(nextCategory)) setTrip('');
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const rawAmount = Number(amount);
    if (!Number.isFinite(rawAmount) || rawAmount === 0) {
      setError('Amount must be a non-zero number.');
      return;
    }
    if (!accountId) {
      setError('Pick an account.');
      return;
    }
    // Expense/income amounts are stored as a positive magnitude — direction
    // comes from `type` (signedAmount() in lib/money.ts), so a stray typed
    // minus can't silently flip it. The exception is a refund: a negative
    // expense. Adjustments encode direction in the sign, so stay as typed.
    const parsedAmount =
      kind === 'adjustment' ? rawAmount : kind === 'refund' ? -Math.abs(rawAmount) : Math.abs(rawAmount);
    const filled = parts?.filter((p) => !isBlankPart(p)) ?? [];
    if (parts) {
      if (filled.length === 0) {
        setError('Fill in at least one part, or undo the split.');
        return;
      }
      if (filled.some((p) => !p.category || !(Number(p.amount) >= 0.01))) {
        setError('Each part needs a category and an amount.');
        return;
      }
      const rest = splitRemainder(rawAmount, filled.map((p) => ({ amount: Number(p.amount) })));
      if (rest < 0) {
        setError('The parts add up to more than the total.');
        return;
      }
    }
    if (kind === 'refund' && !parts && !category) {
      setError('Pick the category this refund comes off.');
      return;
    }
    if (isTransfer && onTransfer) {
      const rateNum = Number(rate);
      if (crossCurrency && !(rateNum > 0)) {
        setError('Enter the exchange rate.');
        return;
      }
      setPending(true);
      const res = await onTransfer({
        budget_id: budgetId,
        date,
        from_account_id: accountId,
        to_account_id: toAccountId,
        amount: Math.abs(rawAmount),
        rate: crossCurrency ? rateNum : null,
        fee: Number(fee) > 0 ? Number(fee) : null,
        comment: comment.trim() || null,
      });
      setPending(false);
      if (!res.ok) setError(res.error);
      return;
    }
    setPending(true);
    const res = await onSubmit({
      budget_id: budgetId,
      date,
      type,
      amount: parsedAmount,
      currency,
      account_id: accountId,
      category: isAdjustment ? 'Adjustment' : parts ? null : category.trim() || null,
      subcategory: isAdjustment || parts ? null : subcategory.trim() || null,
      trip: isTravel && !parts ? trip.trim() || null : null,
      comment: comment.trim() || null,
    }, filled.map((p) => ({
      category: p.category,
      subcategory: p.subcategory || null,
      trip: isTravelCategory(p.category) ? p.trip.trim() || null : null,
      amount: Number(p.amount),
    })));
    setPending(false);
    if (!res.ok) setError(res.error);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Date">
          {({ id }) => (
            <Input
              id={id}
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          )}
        </Field>
        <Field label="Type">
          {({ id }) => (
            <Select id={id} value={kind} onChange={(e) => handleTypeChange(e.target.value as TxType | 'refund')}>
              <option value="expense">Expense</option>
              <option value="refund">Refund</option>
              <option value="income">Income</option>
              <option value="adjustment">Adjustment</option>
            </Select>
          )}
        </Field>
      </div>

      <Field label={transferEnabled ? 'From account' : 'Account'}>
        {({ id }) => (
          <Select
            id={id}
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            required
          >
            <option value="" disabled>
              Pick an account
            </option>
            {choices.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.currency}
              </option>
            ))}
          </Select>
        )}
      </Field>

      {transferEnabled ? (
        <>
          <Field label="To account" hint={isTransfer ? undefined : 'Leave empty for a plain balance adjustment.'}>
            {({ id }) => (
              <Select id={id} value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                <option value="">— balance adjustment only —</option>
                {choices
                  .filter((a) => a.id !== accountId)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {a.currency}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          {crossCurrency && account && toAccount ? (
            <Field label="Exchange rate" hint={`1 ${account.currency} = ? ${toAccount.currency}`}>
              {({ id }) => (
                <Input id={id} type="number" step="0.0001" min="0.0001" value={rate} onChange={(e) => setRate(e.target.value)} />
              )}
            </Field>
          ) : null}
          {isTransfer && toAccount ? (
            <Field label={`Transfer fee (${toAccount.currency}, optional)`} hint="Booked as Bills → Fees on the receiving account.">
              {({ id }) => (
                <Input id={id} type="number" step="0.01" min="0" value={fee} onChange={(e) => setFee(e.target.value)} />
              )}
            </Field>
          ) : null}
        </>
      ) : null}

      {kind === 'refund' ? (
        <p className="text-[12.5px] font-semibold text-ink-soft">
          Pick the category (and trip) you originally paid under — the refund is subtracted from it.
        </p>
      ) : null}

      {isAdjustment || parts ? null : (
      <div className="grid grid-cols-2 gap-4">
        <Field label="Category" className={subcatOptions.length > 0 ? undefined : 'col-span-2'}>
          {({ id }) => (
            <Select id={id} value={category} onChange={(e) => handleCategoryChange(e.target.value)}>
              <option value="">— None —</option>
              {cats.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {subcatOptions.length > 0 ? (
          <Field label="Subcategory">
            {({ id }) => (
              <Select id={id} value={subcategory} onChange={(e) => setSubcategory(e.target.value)}>
                <option value="">— None —</option>
                {subcatOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
      </div>
      )}

      {isTravel && !isAdjustment && !parts ? (
        <Field label="Trip" hint="Pick a previous trip or type a new one.">
          {({ id }) => <TripField id={id} value={trip} onChange={setTrip} suggestions={existingTrips} />}
        </Field>
      ) : null}

      <div className="grid grid-cols-[1fr_auto] gap-3 items-end">
        <Field label={`Amount (${currency})`}>
          {({ id }) => (
            <Input
              id={id}
              type="number"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          )}
        </Field>
        {isAdjustment ? (
          <span className="pb-3 text-[12px] text-ink-mute">{currency}</span>
        ) : (
          <Button type="button" variant="secondary" onClick={parts ? stopSplit : startSplit}>
            {parts ? 'Undo split' : 'Split'}
          </Button>
        )}
      </div>

      {parts ? (
        <SplitEditor
          parts={parts}
          onChange={(next) => {
            setParts(next);
            setError(null);
          }}
          total={Math.abs(Number(amount)) || 0}
          currency={currency}
          categories={cats}
          subcategoriesByCategory={subcategoriesByCategory}
          mostUsedSubcategory={mostUsedSubcategory}
          existingTrips={existingTrips}
        />
      ) : null}

      <Field label="Note">
        {({ id }) => (
          <Input
            id={id}
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional"
          />
        )}
      </Field>

      {error ? (
        <p className="text-[13px] text-out" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-2 flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}
