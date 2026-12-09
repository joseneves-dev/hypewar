'use client';
/*
 * Small Hypewar building blocks on top of Vireo's ax-* classes.
 * Visual styling lives in src/styles/hypewar.css (hw-* classes).
 * Existing exports/props are stable — screens owned by other work import them.
 */
import { useId, type CSSProperties } from 'react';
import type { Creator, Market, Platform, Side } from '../../hypewar/types';
import { KIND_LABEL, PLATFORM, bettingClosesAt, isBettingOpen, multiplier, pct, sideLabel, timeLeft } from '../../hypewar/format';
import {
  IconClock,
  IconFlame,
  IconInstagram,
  IconTikTok,
  IconTrendDown,
  IconTrendUp,
  IconTwitch,
  IconVerified,
  IconYouTube,
} from '../../hypewar/icons';

export function PlatformIcon({ platform, size = 14 }: { platform: Platform; size?: number }) {
  const style = { color: PLATFORM[platform].color };
  if (platform === 'twitch') return <IconTwitch size={size} style={style} />;
  if (platform === 'youtube') return <IconYouTube size={size} style={style} />;
  if (platform === 'tiktok') return <IconTikTok size={size} style={style} />;
  return <IconInstagram size={size} style={style} />;
}

export function PlatformBadge({ platform }: { platform: Platform }) {
  return (
    <span className="ax-badge ax-badge--soft ax-badge--neutral ax-badge--pill" style={{ gap: 5 }}>
      <PlatformIcon platform={platform} size={12} />
      {PLATFORM[platform].label}
    </span>
  );
}

/**
 * Round creator avatar: initials on the creator's tint, platform glyph in the corner.
 * - `ring="platform"` paints the outer ring in the platform colour (default: creator tint).
 * - `glow` adds a soft halo in the creator colour (use on live / featured surfaces).
 * - Size can be overridden responsively from CSS via `--hw-av-size` on any ancestor.
 */
export function CreatorAvatar({
  c,
  size = 48,
  ring = 'creator',
  glow = false,
}: {
  c: Creator;
  size?: number;
  ring?: 'creator' | 'platform';
  glow?: boolean;
}) {
  const initials = c.displayName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const ringColor = ring === 'platform' ? PLATFORM[c.platform].color : `color-mix(in oklab, ${c.color} 55%, transparent)`;
  const dim = `var(--hw-av-size, ${size}px)`;
  return (
    <span className={`hw-avatar${glow ? ' hw-avatar--glow' : ''}`} style={{ '--hw-c': c.color, '--hw-ring': ringColor, '--hw-av-base': `${size}px` } as CSSProperties}>
      <span
        aria-hidden="true"
        className="hw-avatar__face"
        style={{
          width: dim, height: dim, fontSize: `calc(${dim} * 0.36)`,
          background: `linear-gradient(135deg, color-mix(in oklab, ${c.color} 85%, white), color-mix(in oklab, ${c.color} 70%, black))`,
        }}
      >
        {c.image ? <img src={c.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : initials}
      </span>
      <span className="hw-avatar__platform" style={{ padding: `calc(${dim} * 0.06 + 1px)` }}>
        <PlatformIcon platform={c.platform} size={Math.max(10, Math.round(size * 0.26))} />
      </span>
    </span>
  );
}

export function CreatorName({ c, align = 'start' }: { c: Creator; align?: 'start' | 'end' | 'center' }) {
  return (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: align === 'end' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start', minWidth: 0, maxWidth: '100%' }}>
      <span className="ax-cluster" style={{ gap: 4, flexWrap: 'nowrap', maxWidth: '100%' }}>
        <span className="ax-text-truncate" style={{ fontWeight: 'var(--ax-weight-semibold)', color: 'var(--ax-text-strong)' }}>{c.displayName}</span>
        {c.verified && <IconVerified />}
      </span>
      <span style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>@{c.handle}</span>
    </span>
  );
}

/** Colour used for each outcome of a market (creator tint for battles, green/red for yes/no). */
function sideColor(m: Market, side: Side): string {
  if (m.b) return side === 'a' ? m.a.color : m.b.color;
  return side === 'a' ? 'var(--ax-viz-emerald)' : 'var(--ax-viz-red)';
}

/**
 * Two-sided probability bar: side A share vs side B share (pm-AMM prices).
 * `variant="hype"` = thick glowing bar with a spark on the split; `showMultipliers`
 * adds the payout per 1 mUSDC next to each percentage.
 */
export function OddsBar({
  m,
  height = 10,
  showLabels = true,
  showMultipliers = false,
  variant = 'default',
}: {
  m: Market;
  height?: number;
  showLabels?: boolean;
  showMultipliers?: boolean;
  variant?: 'default' | 'hype';
}) {
  const a = m.priceA;
  const colA = sideColor(m, 'a');
  const colB = sideColor(m, 'b');
  return (
    <div className={`hw-odds${variant === 'hype' ? ' hw-odds--hype' : ''}`} style={{ '--hw-a': colA, '--hw-b': colB } as CSSProperties}>
      {showLabels && (
        <div className="hw-odds__labels">
          <span>
            <b className="ax-num hw-odds__pct">{pct(a)}</b> <span className="hw-odds__name">{sideLabel(m, 'a')}</span>
            {showMultipliers && <span className="hw-odds__x ax-num">{multiplier(a).toFixed(2)}x</span>}
          </span>
          <span style={{ textAlign: 'end' }}>
            {showMultipliers && <span className="hw-odds__x ax-num">{multiplier(1 - a).toFixed(2)}x</span>}
            <span className="hw-odds__name">{sideLabel(m, 'b')}</span> <b className="ax-num hw-odds__pct">{pct(1 - a)}</b>
          </span>
        </div>
      )}
      <div
        role="img"
        aria-label={`${sideLabel(m, 'a')} ${pct(a)}, ${sideLabel(m, 'b')} ${pct(1 - a)}`}
        className="hw-odds__track"
        style={{ height }}
      >
        <span className="hw-odds__seg hw-odds__seg--a" style={{ width: `${a * 100}%` }} />
        <span className="hw-odds__seg hw-odds__seg--b" />
        {variant === 'hype' && <span className="hw-odds__spark" style={{ insetInlineStart: `${a * 100}%` }} aria-hidden="true" />}
      </div>
    </div>
  );
}

export function LiveDot({ label = 'Live' }: { label?: string }) {
  return (
    <span className="hw-live">
      <span className="hw-live__dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function StatusBadge({ m }: { m: Market }) {
  if (m.status === 'live') return <LiveDot />;
  const map: Record<Exclude<Market['status'], 'live'>, [string, string]> = {
    upcoming: ['ax-badge--neutral ax-badge--soft', 'Upcoming'],
    disputing: ['ax-badge--warning ax-badge--soft', 'Dispute window'],
    review: ['ax-badge--warning ax-badge--soft', 'Under review'],
    settled: ['ax-badge--neutral ax-badge--soft', 'Settled'],
    refunded: ['ax-badge--neutral ax-badge--soft', 'Refunded'],
  };
  const [cls, label] = map[m.status];
  return <span className={`ax-badge ax-badge--pill ${cls}`}>{label}</span>;
}

export function KindBadge({ m }: { m: Market }) {
  return <span className="ax-badge ax-badge--soft ax-badge--neutral ax-badge--pill">{KIND_LABEL[m.kind]}</span>;
}

/** Heat of a market: 0 = quiet, 1 = hot, 2 = on fire. Volume + crowd based. */
export function heatOf(m: Market): 0 | 1 | 2 {
  if (m.status !== 'live') return 0;
  if (m.volume >= 9_000 || m.traders >= 300) return 2;
  if (m.volume >= 4_000 || m.traders >= 120) return 1;
  return 0;
}

export function HotBadge({ m, heat }: { m?: Market; heat?: 0 | 1 | 2 }) {
  const h = heat ?? (m ? heatOf(m) : 0);
  if (!h) return null;
  return (
    <span className={`hw-hot${h === 2 ? ' hw-hot--fire' : ''}`}>
      <IconFlame size={12} />
      {h === 2 ? 'On fire' : 'Hot'}
    </span>
  );
}

/**
 * Who is gaining right now, from the metric series. Battles: compares each
 * side's recent relative growth. Single-creator markets: trend of side A.
 */
function momentumOf(m: Market): { side: Side; up: boolean; delta: number } | null {
  const s = m.series;
  if (s.length < 3) return null;
  const last = s[s.length - 1];
  const prev = s[Math.max(0, s.length - 1 - Math.max(2, Math.floor(s.length / 4)))];
  const ga = prev.a ? (last.a - prev.a) / prev.a : 0;
  if (m.b && last.b !== undefined && prev.b !== undefined) {
    const gb = prev.b ? (last.b - prev.b) / prev.b : 0;
    return ga >= gb ? { side: 'a', up: true, delta: ga - gb } : { side: 'b', up: true, delta: gb - ga };
  }
  return { side: 'a', up: ga >= 0, delta: ga };
}

export function Momentum({ m, compact = false }: { m: Market; compact?: boolean }) {
  const mo = momentumOf(m);
  if (!mo || m.status !== 'live') return null;
  const who = m.b ? (mo.side === 'a' ? m.a.displayName : m.b.displayName) : m.a.displayName;
  const label = m.b ? `${who} surging` : mo.up ? 'Trending up' : 'Cooling off';
  const pctTxt = `${mo.delta >= 0 ? '+' : ''}${(mo.delta * 100).toFixed(1)}%`;
  return (
    <span className={`hw-momentum${mo.up ? ' hw-momentum--up' : ' hw-momentum--down'}`} title={`${label} (${pctTxt} recent ${m.metric.toLowerCase()})`}>
      {mo.up ? <IconTrendUp size={14} /> : <IconTrendDown size={14} />}
      <span className="ax-text-truncate">{compact ? pctTxt : label}</span>
      {!compact && <span className="ax-num hw-momentum__delta">{pctTxt}</span>}
    </span>
  );
}

/** Live battles count down to when picks close (90% of the battle), not to the end: after that nobody can pick, and
 *  "2 min left" on a battle that is already locked would invite a tap that only gets "picks closed". */
const pickTarget = (m: Market, now: number | null) =>
  m.status === 'upcoming' ? m.startTs : m.status === 'live' && (now === null || isBettingOpen(m, now)) ? bettingClosesAt(m) : m.endTs;

export function Countdown({ m, now }: { m: Market; now: number | null }) {
  const target = pickTarget(m, now);
  const locked = m.status === 'live' && now !== null && !isBettingOpen(m, now);
  const left = now === null ? '—' : timeLeft(target, now);
  const urgent = now !== null && m.status === 'live' && !locked && target - now < 15 * 60_000;
  // Say which clock this is: a bare "1d 21h" read as the battle's end, which the battle page shows.
  const ends = m.status === 'live' && now !== null ? `Battle ends in ${timeLeft(m.endTs, now)}` : undefined;
  return (
    <span className={`ax-num hw-countdown${urgent ? ' hw-countdown--urgent' : ''}`} title={ends}>
      <IconClock size={13} />
      {m.status === 'upcoming' ? `Starts in ${left}` : locked ? 'Picks closed' : m.status === 'live' ? `Picks close in ${left}` : 'Closed'}
    </span>
  );
}

/** Giant segmented countdown (hero). Days/hours/minutes, or hours/minutes/seconds under a day. */
export function BigCountdown({ m, now }: { m: Market; now: number | null }) {
  const locked = m.status === 'live' && now !== null && !isBettingOpen(m, now);
  const target = pickTarget(m, now);
  const s = now === null ? null : Math.max(0, Math.floor((target - now) / 1000));
  const d = s === null ? 0 : Math.floor(s / 86400);
  const parts: [string, string][] =
    s === null
      ? [['--', 'hrs'], ['--', 'min'], ['--', 'sec']]
      : d > 0
        ? [[String(d), 'days'], [String(Math.floor((s % 86400) / 3600)).padStart(2, '0'), 'hrs'], [String(Math.floor((s % 3600) / 60)).padStart(2, '0'), 'min']]
        : [[String(Math.floor(s / 3600)).padStart(2, '0'), 'hrs'], [String(Math.floor((s % 3600) / 60)).padStart(2, '0'), 'min'], [String(s % 60).padStart(2, '0'), 'sec']];
  const urgent = s !== null && m.status === 'live' && !locked && s < 15 * 60;
  const label = m.status === 'upcoming' ? 'Starts in' : locked ? 'Picks closed · ends in' : m.status === 'live' ? 'Picks close in' : 'Closed';
  return (
    <div className={`hw-bigclock${urgent ? ' hw-bigclock--urgent' : ''}`} role="timer" aria-label={`${label} ${s === null ? '' : timeLeft(target, now ?? 0)}`}>
      <span className="hw-bigclock__label" aria-hidden="true">{label}</span>
      <span className="hw-bigclock__row" aria-hidden="true">
        {parts.map(([v, u], i) => (
          <span key={u} className="hw-bigclock__seg-wrap">
            {i > 0 && <span className="hw-bigclock__colon">:</span>}
            <span className="hw-bigclock__seg">
              <span className="hw-bigclock__num ax-num">{v}</span>
              <span className="hw-bigclock__unit">{u}</span>
            </span>
          </span>
        ))}
      </span>
    </div>
  );
}

/** Tiny "live race" chart: both sides' metric lines, shared scale. Decorative + labelled. */
export function RaceSpark({ m, height = 64 }: { m: Market; height?: number }) {
  const gid = useId().replace(/:/g, '');
  const s = m.series;
  if (s.length < 2) return null;
  const vals = s.flatMap((p) => (p.b !== undefined ? [p.a, p.b] : [p.a]));
  if (m.threshold && !m.b) vals.push(m.threshold);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const W = 200;
  const H = 60;
  const xy = (i: number, v: number) => `${((i / (s.length - 1)) * W).toFixed(1)},${(H - 4 - ((v - min) / span) * (H - 8)).toFixed(1)}`;
  const lineA = s.map((p, i) => xy(i, p.a)).join(' ');
  const lineB = m.b ? s.map((p, i) => xy(i, p.b ?? 0)).join(' ') : null;
  const thrY = m.threshold && !m.b ? H - 4 - ((m.threshold - min) / span) * (H - 8) : null;
  const colA = sideColor(m, 'a');
  const colB = m.b ? m.b.color : 'var(--ax-text-subtle)';
  return (
    <svg className="hw-race" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height }} role="img" aria-label={`${m.metric} trend`}>
      <defs>
        <linearGradient id={`${gid}a`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: colA, stopOpacity: 0.35 }} />
          <stop offset="1" style={{ stopColor: colA, stopOpacity: 0 }} />
        </linearGradient>
        {lineB && (
          <linearGradient id={`${gid}b`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: colB, stopOpacity: 0.3 }} />
            <stop offset="1" style={{ stopColor: colB, stopOpacity: 0 }} />
          </linearGradient>
        )}
      </defs>
      {thrY !== null && <line x1="0" x2={W} y1={thrY} y2={thrY} className="hw-race__thr" vectorEffect="non-scaling-stroke" />}
      {lineB && <polygon points={`0,${H} ${lineB} ${W},${H}`} fill={`url(#${gid}b)`} />}
      <polygon points={`0,${H} ${lineA} ${W},${H}`} fill={`url(#${gid}a)`} />
      {lineB && <polyline points={lineB} fill="none" style={{ stroke: colB }} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />}
      <polyline points={lineA} fill="none" style={{ stroke: colA }} strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Demo battles only: fictional creators and data, display only (real battles carry no badge). */
export function DemoBadge() {
  return (
    <span className="ax-badge ax-badge--soft ax-badge--warning ax-badge--pill" title="Fictional creators and data — shown for illustration, not tradable.">
      Demo · fictional · not tradable
    </span>
  );
}
