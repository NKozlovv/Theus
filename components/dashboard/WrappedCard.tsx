import Link from 'next/link';
import { TheusMark } from '@/components/auth/TheusMark';

/** Overview's way into /wrapped: locked until December is entered, then open. */
export function WrappedCard({ year, ready, filled }: { year: number; ready: boolean; filled: number }) {
  if (ready) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-5 rounded-[34px] px-9 py-7 text-white" style={{ background: 'var(--navy)' }}>
        <div className="flex items-center gap-5">
          <TheusMark size={52} tone="white" />
          <div>
            <h2 className="text-[34px] font-extrabold leading-tight tracking-[-0.025em]">Your {year} is ready.</h2>
            <p className="mt-1 text-[15px] text-white/75">What you earned, spent and kept.</p>
          </div>
        </div>
        <Link
          href={`/wrapped?year=${year}`}
          className="flex h-12 items-center rounded-full bg-white px-7 text-[15px] font-extrabold text-ink transition-opacity hover:opacity-85"
        >
          Open wrapped
        </Link>
      </section>
    );
  }
  return (
    <section className="glass glass-nohover !rounded-[34px] px-9 py-7">
      <h2 className="text-[22px] font-extrabold">{year} wrapped unlocks with December</h2>
      <p className="mt-1.5 text-[14px] text-ink-soft">
        {filled} of 12 months are filled. It opens once the year is over and December is in.
      </p>
      <div aria-hidden className="mt-4 flex gap-1.5">
        {Array.from({ length: 12 }, (_, i) => (
          <span
            key={i}
            className="h-2.5 flex-1 rounded-full"
            style={{ background: i < filled ? 'var(--indigo)' : 'rgba(21,26,45,0.14)' }}
          />
        ))}
      </div>
      <Link
        href="/import"
        className="mt-5 inline-flex h-11 items-center rounded-full bg-ink px-6 text-[14px] font-bold text-white transition-opacity hover:opacity-85"
      >
        Import CSV
      </Link>
    </section>
  );
}
