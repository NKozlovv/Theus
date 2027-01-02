'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { reopenAccountAction } from '@/app/actions/accounts';
import { fmtCurrency, fmtEUR } from '@/lib/money';
import type { Currency } from '@/lib/supabase/types';

export interface ClosedAccount {
  id: string;
  name: string;
  currency: Currency;
  native: number;
  closedOn: string;
}

/** Collapsed list under the accounts: the only place closed accounts show up. */
export function ClosedAccounts({ accounts, totalEUR }: { accounts: ClosedAccount[]; totalEUR: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function reopen(id: string) {
    setError(null);
    const res = await reopenAccountAction(id);
    if (res.ok) router.refresh();
    else setError(res.error);
  }

  return (
    <details className="glass !rounded-[26px] p-4 px-[26px]">
      <summary className="cursor-pointer text-[14px] font-bold text-ink-soft">
        Closed accounts ({accounts.length})
        {Math.abs(totalEUR) >= 0.005 ? ` · ${fmtEUR(totalEUR)} still in your total` : ''}
      </summary>
      <div className="mt-3 flex flex-col gap-2">
        {accounts.map((a) => (
          <div key={a.id} className="glass-inner flex flex-wrap items-center gap-3 !rounded-[18px] p-3 px-4">
            <div className="min-w-0 flex-1 basis-[180px]">
              <div className="truncate text-[14px] font-extrabold text-ink">{a.name}</div>
              <div className="text-[12px] font-semibold text-ink-mute">Closed {a.closedOn}</div>
            </div>
            <span className="text-[14px] font-bold tabular-nums text-ink-soft">
              {fmtCurrency(a.native, a.currency)}
            </span>
            <Link href={`/transactions?account=${a.id}`} className="text-[12.5px] font-semibold text-ink-soft hover:underline">
              Transactions
            </Link>
            <button
              type="button"
              onClick={() => reopen(a.id)}
              className="rounded-full border border-white/90 bg-white/[0.66] px-[15px] py-[7px] text-[13px] font-semibold text-ink hover:bg-white"
            >
              Reopen
            </button>
          </div>
        ))}
        {error ? (
          <p className="text-[13px] text-out" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </details>
  );
}
