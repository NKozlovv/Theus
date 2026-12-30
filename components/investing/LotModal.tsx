'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input, Modal } from '@/components/ui';
import { cn } from '@/lib/utils';
import { addLotAction, deleteLotAction, updateLotAction } from '@/app/actions/investing';
import { eur, niceDate } from '@/lib/investing/format';
import { fifo, lotCost, sellProceeds, type Lot } from '@/lib/investing/calc';

export type LotModalMode = 'buy' | 'sell' | 'open' | 'history';

export function LotModal({
  budgetId,
  lots,
  mode,
  onModeChange,
  onClose,
  today,
  suggestedPrice,
  cash,
}: {
  budgetId: string;
  lots: Lot[];
  mode: LotModalMode;
  onModeChange: (m: LotModalMode) => void;
  onClose: () => void;
  today: string;
  /** Latest market price, to pre-fill the buy form. */
  suggestedPrice: number | null;
  /** Uninvested money at the broker, when an IB account exists. */
  cash: number | null;
}) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [shares, setShares] = useState('');
  const [price, setPrice] = useState(suggestedPrice ? suggestedPrice.toFixed(3) : '');
  const [fee, setFee] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const hasOpen = lots.some((l) => l.type === 'open');
  const selling = mode === 'sell';
  const gross = (parseFloat(shares) || 0) * (parseFloat(price) || 0);
  const total = selling ? gross - (parseFloat(fee) || 0) : gross + (parseFloat(fee) || 0);
  const position = fifo(lots);
  // FIFO preview of the sale being typed, ignoring the entry being edited.
  const draft: Lot = {
    id: 'draft',
    type: 'sell',
    date,
    shares: parseFloat(shares) || 0,
    price: parseFloat(price) || 0,
    fee: parseFloat(fee) || 0,
  };
  const preview = selling && draft.shares > 0 ? fifo([...lots.filter((l) => l.id !== editingId), draft]) : null;
  const previewGain = preview && !preview.oversold ? preview.sales.get('draft')?.gain : undefined;

  async function submit() {
    setError(null);
    setFlash(null);
    setPending(true);
    const common = {
      budget_id: budgetId,
      date,
      shares: parseFloat(shares),
      price: parseFloat(price),
      fee: parseFloat(fee || '0'),
    };
    const res = editingId
      ? await updateLotAction({ ...common, id: editingId })
      : await addLotAction({ ...common, type: mode === 'open' || mode === 'sell' ? mode : 'buy' });
    setPending(false);
    if (!res.ok) return setError(res.error);
    if (editingId) {
      setEditingId(null);
      setShares('');
      setFee('1');
      onModeChange('history');
      router.refresh();
      return;
    }
    setFlash(
      (mode === 'open' ? 'Opening position saved: ' : selling ? 'Sale logged: ' : 'Buy logged: ') +
        shares +
        ' shares at ' +
        eur(parseFloat(price), 3) +
        '.',
    );
    setShares('');
    setFee('1');
    router.refresh();
  }

  function startEdit(l: Lot) {
    setEditingId(l.id);
    setDate(l.date);
    setShares(String(l.shares));
    setPrice(String(l.price));
    setFee(String(l.fee));
    setError(null);
    setFlash(null);
    setConfirmId(null);
    onModeChange(l.type);
  }

  async function remove(id: string) {
    if (confirmId !== id) return setConfirmId(id);
    setConfirmId(null);
    const res = await deleteLotAction({ budget_id: budgetId, id });
    if (res.ok) router.refresh();
    else setError(res.error);
  }

  const tab = (k: LotModalMode, text: string) => (
    <button
      key={k}
      type="button"
      onClick={() => {
        setError(null);
        setFlash(null);
        setConfirmId(null);
        setEditingId(null);
        onModeChange(k);
      }}
      className={cn(
        'whitespace-nowrap rounded-full px-3 py-[7px] text-[12.5px] font-bold transition-colors',
        mode === k
          ? 'bg-[linear-gradient(180deg,#5a6be8,#4152d6)] text-white [box-shadow:0_8px_18px_-8px_rgba(74,92,224,.6)]'
          : 'text-ink-soft hover:bg-white/60',
      )}
    >
      {text}
    </button>
  );

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="WEBN position" description="Buys add to your position; sales use up your oldest shares first (FIFO).">
      <div className="flex flex-col gap-4">
        <div className="flex w-fit gap-1 rounded-full bg-white/60 p-1">
          {tab('buy', 'New buy')}
          {tab('sell', 'Sell')}
          {tab('open', 'Existing position')}
          {tab('history', 'History')}
        </div>

        {mode !== 'history' ? (
          <>
            <div className="text-[13px] font-semibold text-ink-soft">
              {editingId
                ? 'Editing this transaction — change anything and save.'
                : mode === 'open'
                ? hasOpen
                  ? 'An opening position is already saved. Remove it in History to replace it.'
                  : 'Enter what you already hold: total shares and your average buy price.'
                : selling
                ? `Log the sale as it appears in IB. You hold ${position.shares.toLocaleString('en-US', { maximumFractionDigits: 4 })} shares; the oldest are sold first.`
                : 'Log the buy as it appears in IB: shares, price per share, and the commission.'}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={mode === 'open' ? 'As of' : selling ? 'Sale date' : 'Buy date'}>
                {({ id }) => <Input id={id} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />}
              </Field>
              <Field label="Shares">
                {({ id }) => (
                  <Input id={id} type="number" min={0} step={0.0001} placeholder="0" value={shares} onChange={(e) => setShares(e.target.value)} />
                )}
              </Field>
              <Field label={mode === 'open' ? 'Average price (€)' : 'Price per share (€)'}>
                {({ id }) => (
                  <Input id={id} type="number" min={0} step={0.001} placeholder="0.00" value={price} onChange={(e) => setPrice(e.target.value)} />
                )}
              </Field>
              <Field label="Fees (€)">
                {({ id }) => (
                  <Input id={id} type="number" min={0} step={0.01} placeholder="0.00" value={fee} onChange={(e) => setFee(e.target.value)} />
                )}
              </Field>
            </div>
            <div className="flex items-center justify-between rounded-[16px] bg-white/60 px-3.5 py-3">
              <span className="text-[12.5px] font-semibold text-ink-soft">{selling ? 'You receive' : 'Total cost'}</span>
              <span className="text-[16px] font-extrabold tabular-nums">{eur(total)}</span>
            </div>
            {previewGain !== undefined ? (
              <div className="flex items-center justify-between px-3.5 text-[12.5px] font-semibold text-ink-soft">
                <span>Realised gain (FIFO, after fees)</span>
                <span className={cn('font-extrabold tabular-nums', previewGain >= 0 ? 'text-in' : 'text-out')}>{eur(previewGain)}</span>
              </div>
            ) : null}
            {mode === 'buy' && cash !== null ? (
              <div className="flex items-center justify-between px-3.5 text-[12.5px] font-semibold text-ink-soft">
                <span>Cash at IB to invest</span>
                <span className="font-extrabold tabular-nums">{eur(cash)}</span>
              </div>
            ) : null}
            {error ? <p className="rounded-[14px] bg-[rgba(242,112,143,.15)] px-3 py-2.5 text-[13px] font-bold text-out" role="alert">{error}</p> : null}
            {flash ? <p className="rounded-[14px] bg-[rgba(31,185,164,.15)] px-3 py-2.5 text-[13px] font-bold text-in">{flash}</p> : null}
            <Button onClick={submit} disabled={pending} className="!py-[13px]">
              {pending ? 'Saving…' : editingId ? 'Save changes' : mode === 'open' ? 'Save opening position' : selling ? 'Log sale' : 'Log buy'}
            </Button>
          </>
        ) : (
          <div className="flex max-h-[420px] flex-col gap-0.5 overflow-y-auto">
            {lots.length === 0 ? (
              <div className="py-6 text-center text-[13px] font-medium text-ink-mute">No transactions yet.</div>
            ) : null}
            {[...lots].reverse().map((l) => {
              const conf = confirmId === l.id;
              return (
                <div
                  key={l.id}
                  className={cn(
                    'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[14px] px-3 py-2.5',
                    conf && 'bg-[rgba(242,112,143,.15)]',
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="whitespace-nowrap text-[13.5px] font-bold">{niceDate(l.date)}</span>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10.5px] font-bold',
                          l.type === 'open' ? 'bg-[rgba(74,92,224,.15)] text-indigo-dark' : 'bg-white/80 text-ink-soft',
                        )}
                      >
                        {l.type === 'open' ? 'Opening' : l.type === 'sell' ? 'Sell' : 'Buy'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[12px] font-semibold tabular-nums text-ink-mute">
                      {l.shares} × {eur(l.price, 3)} = {eur(l.type === 'sell' ? sellProceeds(l) : lotCost(l))}
                      {l.type === 'sell' ? ` · gain ${eur(position.sales.get(l.id)?.gain ?? 0)}` : ''}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => startEdit(l)}
                      className="whitespace-nowrap rounded-full bg-white/70 px-2.5 py-1.5 text-[11.5px] font-bold text-ink-mute hover:bg-white"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(l.id)}
                      className={cn(
                        'whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11.5px] font-bold',
                        conf ? 'bg-[#e0568a] text-white' : 'bg-white/70 text-ink-mute hover:bg-white',
                      )}
                    >
                      {conf ? 'Confirm' : 'Remove'}
                    </button>
                  </div>
                </div>
              );
            })}
            {error ? <p className="mt-2 text-[13px] font-bold text-out" role="alert">{error}</p> : null}
          </div>
        )}
      </div>
    </Modal>
  );
}
