'use client';
/*
 * Hypewar arena kit — shared pieces for the battle, bets, create and verify
 * screens: glowing avatars, count-up numbers, confetti burst, toast, stepper,
 * derived market stats (momentum, hype, pace) and a few extra icons.
 * Styles live in src/styles/hypewar-screens.css (hx-* classes).
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Creator, Market, Side } from '../../hypewar/types';
import { PLATFORM, compact } from '../../hypewar/format';
import { PlatformIcon } from './Bits';
import { IconCheck, IconVerified } from '../../hypewar/icons';

/* ───────────────────────── icons (24x24, stroke=currentColor) ───────────────────────── */

type IP = { size?: number; style?: CSSProperties; className?: string };
function I({ children, size = 16, style, className }: IP & { children: ReactNode }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
      {children}
    </svg>
  );
}
export const IconTrendUp = (p: IP) => (<I {...p}><path d="M3 17l6 -6l4 4l8 -8" /><path d="M14 7l7 0l0 7" /></I>);
export const IconTrendDown = (p: IP) => (<I {...p}><path d="M3 7l6 6l4 -4l8 8" /><path d="M21 10l0 7l-7 0" /></I>);
export const IconCopy = (p: IP) => (<I {...p}><path d="M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z" /><path d="M4.012 16.737a2 2 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1" /></I>);
export const IconSparkles = (p: IP) => (<I {...p}><path d="M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z" /></I>);
export const IconArrowRight = (p: IP) => (<I {...p}><path d="M5 12l14 0" /><path d="M13 18l6 -6" /><path d="M13 6l6 6" /></I>);
export const IconArrowLeft = (p: IP) => (<I {...p}><path d="M5 12l14 0" /><path d="M5 12l6 6" /><path d="M5 12l6 -6" /></I>);
export const IconLock = (p: IP) => (<I {...p}><path d="M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z" /><path d="M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0" /><path d="M8 11v-4a4 4 0 1 1 8 0v4" /></I>);
export const IconHash = (p: IP) => (<I {...p}><path d="M5 9l14 0" /><path d="M5 15l14 0" /><path d="M11 4l-4 16" /><path d="M17 4l-4 16" /></I>);
export const IconX = (p: IP) => (<I {...p}><path d="M18 6l-12 12" /><path d="M6 6l12 12" /></I>);
export const IconEye = (p: IP) => (<I {...p}><path d="M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0" /><path d="M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6" /></I>);
export const IconUserPlus = (p: IP) => (<I {...p}><path d="M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0" /><path d="M16 19h6" /><path d="M19 16v6" /><path d="M6 21v-2a4 4 0 0 1 4 -4h4" /></I>);
export const IconPlayerPlay = (p: IP) => (<I {...p}><path d="M7 4v16l13 -8z" /></I>);
export const IconTarget = (p: IP) => (<I {...p}><path d="M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /><path d="M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0" /><path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" /></I>);
export const IconGift = (p: IP) => (<I {...p}><path d="M3 9a1 1 0 0 1 1 -1h16a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1z" /><path d="M12 8l0 13" /><path d="M19 12v7a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-7" /><path d="M7.5 8a2.5 2.5 0 0 1 0 -5a4.8 8 0 0 1 4.5 5a4.8 8 0 0 1 4.5 -5a2.5 2.5 0 0 1 0 5" /></I>);
export const IconLink = (p: IP) => (<I {...p}><path d="M9 15l6 -6" /><path d="M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464" /><path d="M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463" /></I>);
export const IconChevronDown = (p: IP) => (<I {...p}><path d="M6 9l6 6l6 -6" /></I>);
export const IconRocket = (p: IP) => (<I {...p}><path d="M4 13a8 8 0 0 1 7 7a6 6 0 0 0 3 -5a9 9 0 0 0 6 -8a3 3 0 0 0 -3 -3a9 9 0 0 0 -8 6a6 6 0 0 0 -5 3" /><path d="M7 14a6 6 0 0 0 -3 6a6 6 0 0 0 6 -3" /><path d="M15 9m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /></I>);
export const IconBroadcast = (p: IP) => (<I {...p}><path d="M18.364 19.364a9 9 0 1 0 -12.728 0" /><path d="M15.536 16.536a5 5 0 1 0 -7.072 0" /><path d="M11 13a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /></I>);
export const IconBlocks = (p: IP) => (<I {...p}><path d="M14 4a1 1 0 0 1 1 -1h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1z" /><path d="M3 14h12a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2h3a2 2 0 0 1 2 2v12" /></I>);
export const IconScale = (p: IP) => (<I {...p}><path d="M7 20l10 0" /><path d="M6 6l6 -1l6 1" /><path d="M12 3l0 17" /><path d="M9 12l-3 -6l-3 6a3 3 0 0 0 6 0" /><path d="M21 12l-3 -6l-3 6a3 3 0 0 0 6 0" /></I>);

/* ───────────────────────── hooks ───────────────────────── */

export function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let mq: MediaQueryList | null = null;
    try { mq = window.matchMedia('(prefers-reduced-motion: reduce)'); } catch { return; }
    const on = () => setReduce(!!mq?.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq?.removeEventListener?.('change', on);
  }, []);
  return reduce;
}

/** Bumps whenever the Vireo theme changes (light/dark, accent) — use as a chart key. */
export function useThemeKey(): number {
  const [k, setK] = useState(0);
  useEffect(() => {
    const bump = () => setK((x) => x + 1);
    document.addEventListener('ax:change', bump);
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ax-theme', 'data-ax-accent', 'class'] });
    return () => { document.removeEventListener('ax:change', bump); mo.disconnect(); };
  }, []);
  return k;
}

/** Resolve `var(--token)` colours to literals (ApexCharts needs concrete colours). null until mounted. */
export function useResolvedColors(colors: string[], themeKey: number): string[] | null {
  const [out, setOut] = useState<string[] | null>(null);
  const sig = colors.join('|');
  useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    setOut(sig.split('|').map((c) => {
      const mm = c.trim().match(/^var\((--[^),]+)/);
      return mm ? cs.getPropertyValue(mm[1]).trim() || '#888' : c;
    }));
  }, [sig, themeKey]);
  return out;
}

/**
 * Animated number. Starts a little below `target` (same on server and client,
 * so hydration matches) and eases up on mount; later changes ease from the
 * previous value. Jumps straight there under prefers-reduced-motion.
 */
export function useCountUp(target: number, duration = 1100, from = 0.82): number {
  const reduce = useReducedMotion();
  const [val, setVal] = useState(() => Math.round(target * from));
  const cur = useRef(val);
  useEffect(() => {
    if (reduce) { cur.current = target; setVal(target); return; }
    const start = cur.current;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - k, 3);
      const v = start + (target - start) * e;
      cur.current = v;
      setVal(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, reduce]);
  return val;
}

/** Demo "live" ticker: nudges a value every few seconds while the market is live (client only). */
export function useLiveTicker(base: number, active: boolean, seed = 1, everyMs = 3500): number {
  const [v, setV] = useState(base);
  useEffect(() => { setV(base); }, [base]);
  useEffect(() => {
    if (!active) return;
    let s = seed >>> 0;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const t = setInterval(() => setV((x) => Math.max(0, Math.round(x + base * (r() * 0.006 - 0.0015)))), everyMs + seed * 137);
    return () => clearInterval(t);
  }, [active, base, seed, everyMs]);
  return v;
}

/* ───────────────────────── derived market stats ───────────────────────── */

export const sideColor = (m: Market, s: Side) => (m.b ? (s === 'a' ? m.a.color : m.b.color) : s === 'a' ? 'var(--ax-success-500)' : 'var(--ax-danger-500)');

/** Human outcome label: creator names for battles, Over/Under for lines, Yes/No for milestones. */
export function outcomeLabel(m: Market, s: Side, short = false): string {
  if (m.b) return s === 'a' ? m.a.displayName : m.b.displayName;
  if (m.kind === 'go_live') return s === 'a' ? 'Goes live' : 'Stays offline';
  if (m.kind === 'over_under') {
    const line = compact(m.threshold ?? 0);
    return short ? (s === 'a' ? 'Over' : 'Under') : s === 'a' ? `Over ${line}` : `Under ${line}`;
  }
  return s === 'a' ? 'Yes' : 'No';
}

/** Settled result in words: "X won" for battles and lines, "X went live" / "X had the top peak" for yes/no kinds. */
export function resultText(m: Market, w: Side): string {
  if (m.kind === 'go_live') return w === 'a' ? `${m.a.displayName} went live` : `${m.a.displayName} stayed offline`;
  if (m.kind === 'group_leg') return w === 'a' ? `${m.a.displayName} had the top peak` : `${m.a.displayName} wasn't the top peak`;
  return `${m.b ? (w === 'a' ? m.a : m.b).displayName : outcomeLabel(m, w)} won`;
}

export interface Momentum { score: number; leader: Side | null; gainA: number; gainB: number; relA: number; relB: number; window: number }
/** Who is gaining faster over the last few snapshots. score in [-1, 1]: +1 = all A, -1 = all B. */
export function momentum(m: Market, k = 4): Momentum {
  const s = m.series;
  const n = s.length;
  if (n < 2) return { score: 0, leader: null, gainA: 0, gainB: 0, relA: 0, relB: 0, window: 0 };
  const w = Math.min(k, n - 1);
  const p0 = s[n - 1 - w];
  const p1 = s[n - 1];
  const gainA = p1.a - p0.a;
  const gainB = (p1.b ?? 0) - (p0.b ?? 0);
  const relA = gainA / Math.max(1, p0.a);
  const relB = gainB / Math.max(1, p0.b ?? 1);
  const den = Math.abs(relA) + Math.abs(relB);
  const score = m.b ? (den ? (relA - relB) / den : 0) : Math.max(-1, Math.min(1, relA * 12));
  return { score, leader: Math.abs(score) < 0.05 ? null : score > 0 ? 'a' : 'b', gainA, gainB, relA, relB, window: w };
}

/** Hype score 0–100 from volume and crowd size (log-scaled so small markets still register). */
export function hypeScore(m: Market): number {
  if (!m.volume && !m.traders) return 6;
  return Math.max(4, Math.min(99, Math.round(20 * Math.log10(m.volume + 1) + 10 * Math.log10(m.traders + 1) - 8)));
}
export function hypeTier(h: number): { label: string; tone: string } {
  if (h >= 88) return { label: 'Absolutely cooking', tone: 'var(--ax-danger-500)' };
  if (h >= 72) return { label: 'On fire', tone: 'var(--ax-warning-500)' };
  if (h >= 50) return { label: 'Heating up', tone: 'var(--ax-viz-amber)' };
  return { label: 'Warming up', tone: 'var(--ax-text-muted)' };
}

/** Linear projection of a single-creator metric to the end of the window. */
export function projection(m: Market): number | null {
  const s = m.series;
  if (s.length < 3) return null;
  const n = s.length;
  const w = Math.min(6, n - 1);
  const rate = (s[n - 1].a - s[n - 1 - w].a) / (s[n - 1].t - s[n - 1 - w].t);
  return Math.max(0, Math.round(s[n - 1].a + rate * Math.max(0, m.endTs - s[n - 1].t)));
}

export const ago = (ms: number) => {
  const mm = Math.round(ms / 60_000);
  if (mm < 1) return 'just now';
  if (mm < 60) return `${mm}m ago`;
  const h = Math.round(mm / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

/** Split a countdown into display cells. */
export function clockCells(target: number, now: number | null): { v: string; l: string }[] {
  if (now === null) return [{ v: '--', l: 'hrs' }, { v: '--', l: 'min' }, { v: '--', l: 'sec' }];
  const s = Math.max(0, Math.floor((target - now) / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const mi = Math.floor((s % 3600) / 60);
  const se = s % 60;
  const p = (x: number) => String(x).padStart(2, '0');
  return d > 0
    ? [{ v: String(d), l: d === 1 ? 'day' : 'days' }, { v: p(h), l: 'hrs' }, { v: p(mi), l: 'min' }]
    : [{ v: p(h), l: 'hrs' }, { v: p(mi), l: 'min' }, { v: p(se), l: 'sec' }];
}

/* ───────────────────────── visual pieces ───────────────────────── */

const initialsOf = (name: string) => name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

/** Creator avatar with a platform-coloured ring and a soft glow in the creator's colour. */
export function GlowAvatar({ c, size = 96, live = false, dim = false, crown = false }: { c: Creator; size?: number; live?: boolean; dim?: boolean; crown?: boolean }) {
  return (
    <span
      className={`hx-glowav${live ? ' is-live' : ''}${dim ? ' is-dim' : ''}`}
      style={{ '--c': c.color, '--p': PLATFORM[c.platform].color, '--s': `${size}px` } as CSSProperties}
    >
      <span className="hx-glowav__ring" aria-hidden="true" />
      <span className="hx-glowav__face" aria-hidden="true">{c.image ? <img src={c.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : initialsOf(c.displayName)}</span>
      <span className="hx-glowav__plat" title={PLATFORM[c.platform].label}><PlatformIcon platform={c.platform} size={Math.max(12, size * 0.2)} /></span>
      {c.verified && size >= 56 && <span className="hx-glowav__ver"><IconVerified size={Math.max(14, size * 0.2)} /></span>}
      {crown && <span className="hx-glowav__crown" aria-label="Winner"><CrownGlyph size={Math.max(18, size * 0.32)} /></span>}
    </span>
  );
}

function CrownGlyph({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" stroke="none" aria-hidden="true">
      <path d="M3 8l4.5 4l4.5 -7l4.5 7l4.5 -4l-2 11h-14z" />
    </svg>
  );
}

/** Fan avatar for wallets — deterministic gradient squircle with two letters. */
export function FanAvatar({ wallet, size = 36 }: { wallet: string; size?: number }) {
  let h = 0;
  for (let i = 0; i < wallet.length; i++) h = (h * 31 + wallet.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return (
    <span className="hx-fan" aria-hidden="true" style={{ '--h': hue, '--s': `${size}px` } as CSSProperties}>
      {wallet.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase()}
    </span>
  );
}

/** Pulsing LIVE pill. */
export function LivePill({ label = 'Live' }: { label?: string }) {
  return (
    <span className="hx-live">
      <span className="hx-live__dot" aria-hidden="true" />
      {label}
    </span>
  );
}

/** Confetti-like burst. Renders nothing under prefers-reduced-motion. */
export function Burst({ colors, count = 28, seed = 7 }: { colors: string[]; count?: number; seed?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return null;
  let s = seed >>> 0;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  return (
    <span className="hx-burst" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const ang = (i / count) * Math.PI * 2 + r() * 0.4;
        const dist = 70 + r() * 110;
        return (
          <i
            key={i}
            style={{
              '--dx': `${Math.cos(ang) * dist}px`, '--dy': `${Math.sin(ang) * dist - 30}px`, '--rot': `${Math.round(r() * 720 - 360)}deg`,
              '--c': colors[i % colors.length], '--d': `${Math.round(r() * 120)}ms`, '--w': `${6 + Math.round(r() * 6)}px`,
              borderRadius: i % 3 === 0 ? '50%' : '2px',
            } as CSSProperties}
          />
        );
      })}
    </span>
  );
}

/** Toast in Vireo's .ax-toast skin, bottom-centre, auto-dismisses. */
export function HwToast({ title, message, onClose, tone = 'success', icon }: { title: string; message?: ReactNode; onClose: () => void; tone?: 'success' | 'accent' | 'info'; icon?: ReactNode }) {
  useEffect(() => {
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [onClose]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return createPortal(
    <div className="hx-toast-region" aria-live="polite">
      <div className={`ax-toast ax-toast--${tone} hx-toast`} role="status">
        <span className="ax-toast__icon">{icon ?? <IconCheck size={18} />}</span>
        <div className="ax-toast__content">
          <p className="ax-toast__title">{title}</p>
          {message && <p className="ax-toast__message">{message}</p>}
        </div>
        <button type="button" className="ax-toast__dismiss" onClick={onClose} aria-label="Dismiss notification"><IconX size={16} /></button>
      </div>
    </div>,
    document.body,
  );
}

/** Vireo wizard-style circular stepper (connector lines, check on done, icon on current). */
export function Stepper({ steps, current, onGo, maxReached }: { steps: { label: string; hint?: string; icon: ReactNode }[]; current: number; onGo?: (i: number) => void; maxReached?: number }) {
  const reach = maxReached ?? current;
  return (
    <ol className="hx-stepper" aria-label="Progress">
      {steps.map((s, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'todo';
        return (
          <li key={s.label} className={`hx-stepper__item is-${state}`}>
            {i > 0 && <span className="hx-stepper__line" aria-hidden="true" />}
            <button
              type="button"
              className="hx-stepper__dot"
              disabled={!onGo || i > reach || i === current}
              onClick={() => onGo?.(i)}
              aria-current={i === current ? 'step' : undefined}
              aria-label={`Step ${i + 1}: ${s.label}${state === 'done' ? ' (done)' : ''}`}
            >
              {state === 'done' ? <IconCheck size={18} /> : state === 'current' ? s.icon : i + 1}
            </button>
            <span className="hx-stepper__label">{s.label}</span>
            {s.hint && <span className="hx-stepper__hint">{s.hint}</span>}
          </li>
        );
      })}
    </ol>
  );
}
