'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

/** Building blocks of the /wrapped slides, laid out on a fixed 1280×800 stage. */

export const INK = '#151a2d';
export const SOFT = '#454c63';
export const NAVY = '#1f2742';
export const GROUND = 'linear-gradient(150deg,#ffd6e4 0%,#e9d4fb 32%,#cfe0ff 60%,#c9f0ea 100%)';

export const GLASS: CSSProperties = {
  background:
    'linear-gradient(140deg,rgba(255,255,255,0.72),rgba(255,255,255,0.34) 45%,rgba(255,255,255,0.54))',
  border: '1px solid rgba(255,255,255,0.72)',
  boxShadow: '0 24px 50px -22px rgba(31,39,66,0.34),inset 0 1.5px 0 rgba(255,255,255,0.95)',
};
export const DARK_GLASS: CSSProperties = {
  background: 'rgba(255,255,255,0.08)',
  border: '1px solid rgba(255,255,255,0.16)',
};

/** Style with an animation delay in seconds. */
export const delayed = (d: number, style: CSSProperties = {}): CSSProperties =>
  ({ ...style, '--d': `${d.toFixed(2)}s` }) as CSSProperties;

/** The Theus mark, its slabs dropping into a stack. */
export function Stacks({
  size,
  color,
  d,
  style,
}: {
  size: number;
  color: string;
  d: number;
  style: CSSProperties;
}) {
  const slab = (x: number, y: number, width: number, k: number) => (
    <rect
      className="wr-an wr-slab"
      style={delayed(d + k * 0.22)}
      x={x}
      y={y}
      width={width}
      height={11}
      rx={2.5}
      fill={color}
    />
  );
  return (
    <svg
      aria-hidden
      viewBox="0 0 64 64"
      width={size}
      height={size}
      style={{ position: 'absolute', overflow: 'visible', ...style }}
    >
      {slab(6, 44, 52, 0)}
      {slab(11, 30, 42, 1)}
      <g transform="rotate(-12 32 18)">{slab(17, 13, 30, 2)}</g>
    </svg>
  );
}

export function Ring({ size, color, d, width = 26, style }: { size: number; color: string; d: number; width?: number; style: CSSProperties }) {
  return (
    <div
      aria-hidden
      className="wr-an wr-burst"
      style={delayed(d, {
        position: 'absolute',
        width: size,
        height: size,
        boxSizing: 'border-box',
        borderRadius: '50%',
        border: `${width}px solid ${color}`,
        ...style,
      })}
    />
  );
}

export function Dot({ size, color, d, style }: { size: number; color: string; d: number; style: CSSProperties }) {
  return (
    <div
      aria-hidden
      className="wr-an wr-pop"
      style={delayed(d, {
        position: 'absolute',
        width: size,
        height: size,
        borderRadius: '50%',
        background: color,
        ...style,
      })}
    />
  );
}

/** Counts from 0 to `target`, easing out. Starts after `delay` seconds. */
export function CountUp({
  target,
  delay,
  format,
}: {
  target: number;
  delay: number;
  format: (n: number) => string;
}) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now() + delay * 1000;
    const step = (now: number) => {
      const p = Math.min(Math.max((now - start) / 2000, 0), 1);
      setValue(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // Frames don't run in a background tab; the figure must still arrive.
    const done = window.setTimeout(() => setValue(target), delay * 1000 + 2300);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(done);
    };
  }, [target, delay]);
  return (
    <>
      <span aria-hidden>{format(value)}</span>
      <span className="sr-only">{format(target)}</span>
    </>
  );
}

export function Words({ text, start }: { text: string; start: number }) {
  return (
    <>
      {text.split(' ').map((word, i) => (
        <span key={i}>
          <span className="wr-an wr-rise" style={delayed(start + i * 0.08, { display: 'inline-block' })}>
            {word}
          </span>{' '}
        </span>
      ))}
    </>
  );
}

export function Stat({
  label,
  value,
  note,
  dark = false,
  compact = false,
  d,
}: {
  label: string;
  value: ReactNode;
  note: ReactNode;
  dark?: boolean;
  /** Shorter tile, for slides that stack three rows. */
  compact?: boolean;
  d: number;
}) {
  const soft = dark ? '#c9cfe6' : SOFT;
  return (
    <div
      className="wr-an wr-pop"
      style={delayed(d, { ...(dark ? DARK_GLASS : GLASS), borderRadius: 24, padding: compact ? '16px 22px' : '22px 24px', minWidth: 0 })}
    >
      <div style={{ fontSize: 14, fontWeight: 700, color: soft }}>{label}</div>
      <div className="truncate tabular-nums" style={{ marginTop: compact ? 2 : 8, fontSize: compact ? 30 : 36, fontWeight: 800, letterSpacing: '-0.02em' }}>
        {value}
      </div>
      <div className="truncate" style={{ marginTop: compact ? 0 : 6, fontSize: 14, color: soft }}>
        {note}
      </div>
    </div>
  );
}

export function Grid({ columns, children, gap = 18 }: { columns: number; children: ReactNode; gap?: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns},minmax(0,1fr))`, gap }}>
      {children}
    </div>
  );
}
