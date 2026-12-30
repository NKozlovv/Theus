import { fmtEUR, txToEUR } from '@/lib/money';
import type { Transaction } from '@/lib/supabase/types';

/**
 * Three stat cards — Money in / Money out / Net (design_handoff_theus_
 * rehaul README "Transactions"). Same glass-card + hover contract as
 * every other level-1 panel.
 */
export function StatStrip({
  transactions,
  budgetFxRate,
}: {
  transactions: Transaction[];
  budgetFxRate: number;
}) {
  let inEUR = 0;
  let spentEUR = 0;
  let refundedEUR = 0;
  for (const t of transactions) {
    const eur = txToEUR(t, budgetFxRate);
    if (t.type === 'income') inEUR += eur;
    else if (t.type === 'expense') {
      // A refund is a negative expense: it reduces spend, it isn't spend.
      if (eur < 0) refundedEUR -= eur;
      else spentEUR += eur;
    }
  }
  // Refunds come off what went out. When they outweigh it (e.g. the Refunds
  // filter), Money out stops at zero and Net carries the difference.
  const outEUR = Math.max(0, spentEUR - refundedEUR);
  const net = inEUR - spentEUR + refundedEUR;

  // Spell out the sum, so it's clear the headline figure is already after refunds.
  const refundNote =
    refundedEUR === 0
      ? ''
      : spentEUR >= refundedEUR
        ? `${fmtEUR(spentEUR)} spent − ${fmtEUR(refundedEUR)} refunded`
        : `${fmtEUR(spentEUR)} spent, ${fmtEUR(refundedEUR)} refunded`;

  const tiles = [
    { hue: 'var(--teal)', label: 'Money in', value: fmtEUR(inEUR), color: '#12a08c' },
    { hue: 'var(--coral)', label: 'Money out', value: fmtEUR(outEUR === 0 ? 0 : -outEUR), color: '#d94a6f', sub: refundNote },
    { hue: 'var(--navy)', label: 'Net', value: fmtEUR(net), color: '#151a2d' },
  ];

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="glass !rounded-[22px] p-5 px-[22px]">
          <div className="flex items-center gap-2">
            <span className="h-[9px] w-[9px] shrink-0 rounded-[2px]" style={{ background: tile.hue }} />
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink-mute">{tile.label}</span>
          </div>
          <div
            className="mt-2 text-[27px] font-extrabold -tracking-[0.03em] tabular-nums"
            style={{ color: tile.color }}
          >
            {tile.value}
          </div>
          {tile.sub ? <div className="mt-1 text-[12px] font-semibold text-ink-soft">{tile.sub}</div> : null}
        </div>
      ))}
    </div>
  );
}
