'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { WrappedStats } from '@/lib/wrapped/stats';
import { buildSlides } from './slides';
import { DARK_GLASS, delayed, GLASS, INK, SOFT, Words } from './parts';
import './wrapped.css';

const WIDTH = 1280;
const HEIGHT = 800;

export function WrappedStory({ stats }: { stats: WrappedStats }) {
  const router = useRouter();
  const slides = useMemo(() => buildSlides(stats), [stats]);
  const [index, setIndex] = useState(0);
  // Bumped by "Play again" so even a one-slide story would remount.
  const [run, setRun] = useState(0);
  /** Null until measured, so nothing animates at the wrong size. */
  const [scale, setScale] = useState<number | null>(null);

  const last = slides.length - 1;
  const next = useCallback(() => setIndex((i) => Math.min(last, i + 1)), [last]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
      else if (e.key === 'Escape') router.push('/dashboard');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, back, router]);

  const slide = slides[Math.min(index, last)]!;
  const fg = slide.dark ? '#ffffff' : INK;
  const soft = slide.dark ? '#c9cfe6' : SOFT;
  const on = fg;
  const off = slide.dark ? 'rgba(255,255,255,0.24)' : 'rgba(21,26,45,0.18)';
  const button = 'flex h-[46px] items-center rounded-full px-6 text-[15px] font-bold transition-opacity hover:opacity-85';

  return (
    <main className="fixed inset-0 overflow-hidden" style={{ background: slide.background }}>
      {scale === null ? null : (
        <div
          key={`${run}-${slide.id}`}
          className="absolute left-1/2 top-1/2 flex flex-col"
          style={{
            width: WIDTH,
            height: HEIGHT,
            padding: '28px 56px 32px',
            color: fg,
            transform: `translate(-50%, -50%) scale(${scale})`,
            isolation: 'isolate',
          }}
        >
          <div aria-hidden className="absolute inset-0" style={{ zIndex: -1 }}>
            {slide.deco}
          </div>
          {slide.wipe.map((color, i) => (
            <div
              key={i}
              aria-hidden
              className="wr-an wr-wipe pointer-events-none absolute inset-y-0"
              style={delayed(i * 0.09, { left: '-10%', width: '120%', zIndex: 5, background: color, transform: 'translateX(170%) skewX(-18deg)' })}
            />
          ))}

          <div aria-hidden className="flex gap-1.5">
            {slides.map((s, i) => (
              <span key={s.id} className="h-[5px] flex-1 overflow-hidden rounded-full" style={{ background: i < index ? on : off }}>
                {i === index ? (
                  <span className="wr-an wr-growx block h-full" style={delayed(0.4, { background: on, animationDuration: '2.2s' })} />
                ) : null}
              </span>
            ))}
          </div>
          <div className="mt-4 flex justify-between text-[14px] font-bold" style={{ color: soft }}>
            <span>Theus · {stats.year} wrapped</span>
            <Link href="/dashboard" className="relative z-10 hover:opacity-70">
              Close
            </Link>
          </div>

          {slide.headline ? (
            <div className="mt-[34px]">
              {slide.kicker ? (
                <div className="wr-an wr-slide text-[18px] font-bold" style={delayed(0.45, { color: soft })}>
                  {slide.kicker}
                </div>
              ) : null}
              <h1 className="mt-2 max-w-[960px] text-[50px] font-extrabold leading-[1.08] tracking-[-0.025em]">
                <Words text={slide.headline} start={0.55} />
              </h1>
              {slide.sub ? (
                <p className="wr-an wr-rise mt-3.5 max-w-[800px] text-[18px] leading-normal" style={delayed(0.95, { color: soft })}>
                  {slide.sub}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex min-h-0 flex-1 flex-col justify-center py-[18px]">{slide.body}</div>

          <div className="relative z-10 flex items-center justify-between">
            {index > 0 ? (
              <button type="button" onClick={back} className={button} style={slide.dark ? DARK_GLASS : GLASS}>
                Back
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => {
                if (index < last) return next();
                setIndex(0);
                setRun((r) => r + 1);
              }}
              className={button}
              style={{ background: slide.dark ? '#ffffff' : INK, color: slide.dark ? INK : '#ffffff' }}
            >
              {index < last ? 'Next' : 'Play again'}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
