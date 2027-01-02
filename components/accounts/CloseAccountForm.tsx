'use client';

import { useState } from 'react';
import { Button, Field, Input, Select } from '@/components/ui';
import { fmtCurrency } from '@/lib/money';
import type { Account } from '@/lib/supabase/types';

export interface CloseChoice {
  /** Account that takes (or covers) the balance; null closes it as it is. */
  moveToId: string | null;
  /** The balance in that account's currency. Only sent across currencies. */
  otherAmount: number | null;
}

/** Close an account, either moving its balance elsewhere first or leaving it as it is. */
export function CloseAccountForm({
  account,
  cash,
  targets,
  fxRate,
  onSubmit,
  onCancel,
}: {
  account: Account;
  /** Balance from transactions alone, in the account's currency. */
  cash: number;
  /** Other open accounts. */
  targets: Account[];
  fxRate: number;
  onSubmit: (choice: CloseChoice) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCancel: () => void;
}) {
  const balance = Math.round(cash * 100) / 100;
  const canMove = balance !== 0 && targets.length > 0;
  const [move, setMove] = useState(canMove && balance > 0);
  const [targetId, setTargetId] = useState(
    () => (targets.find((a) => a.currency === account.currency) ?? targets[0])?.id ?? '',
  );
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const target = targets.find((a) => a.id === targetId);
  const cross = !!target && target.currency !== account.currency;
  const converted = account.currency === 'USD' ? Math.abs(balance) * fxRate : Math.abs(balance) / fxRate;
  const otherAmount = typed ?? converted.toFixed(2);
  const shown = fmtCurrency(balance, account.currency);

  async function submit() {
    setError(null);
    if (move && cross && !(Number(otherAmount) > 0)) {
      setError('Enter the amount in the other account’s currency.');
      return;
    }
    setPending(true);
    const res = await onSubmit({
      moveToId: move ? targetId : null,
      otherAmount: move && cross ? Number(otherAmount) : null,
    });
    setPending(false);
    if (!res.ok) setError(res.error);
  }

  return (
    <div className="flex flex-col gap-4">
      {balance !== 0 ? (
        <p className="text-[13.5px] font-bold text-ink">
          Balance: <span className="tabular-nums" style={{ color: balance < 0 ? 'var(--out)' : undefined }}>{shown}</span>
        </p>
      ) : null}

      {canMove ? (
        <Field label="What happens to it">
          {({ id }) => (
            <Select id={id} value={move ? 'move' : 'keep'} onChange={(e) => setMove(e.target.value === 'move')}>
              <option value="move">{balance > 0 ? 'Move it to another account' : 'Cover it from another account'}</option>
              <option value="keep">Just close, leave the balance as it is</option>
            </Select>
          )}
        </Field>
      ) : null}

      {move ? (
        <>
          <Field label={balance > 0 ? 'Move to' : 'Cover from'} hint="Saved as a transfer dated today.">
            {({ id }) => (
              <Select
                id={id}
                value={targetId}
                onChange={(e) => {
                  setTargetId(e.target.value);
                  setTyped(null);
                }}
              >
                {targets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.currency}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {cross && target ? (
            <Field label={`Amount in ${target.currency}`} hint="At today’s rate. Change it to what the bank actually moved.">
              {({ id }) => (
                <Input id={id} type="number" step="0.01" min="0.01" value={otherAmount} onChange={(e) => setTyped(e.target.value)} />
              )}
            </Field>
          ) : null}
        </>
      ) : balance !== 0 ? (
        <p className="text-[13px] font-medium text-ink-soft">
          The account disappears from your lists, but {shown} stays counted in your total.
        </p>
      ) : null}

      {error ? (
        <p className="text-[13px] text-out" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>
          Keep it open
        </Button>
        <Button onClick={submit} disabled={pending}>
          {pending ? 'Closing…' : 'Close account'}
        </Button>
      </div>
    </div>
  );
}
