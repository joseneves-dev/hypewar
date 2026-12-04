'use client';
/* Small Hypewar building blocks on top of Vireo's ax-* classes. */
import type { CSSProperties } from 'react';
import type { Creator, Market, Platform } from '../../hypewar/types';
import { KIND_LABEL, PLATFORM, pct, sideLabel, timeLeft } from '../../hypewar/format';
import { IconClock, IconInstagram, IconTwitch, IconVerified, IconYouTube } from '../../hypewar/icons';

export function PlatformIcon({ platform, size = 14 }: { platform: Platform; size?: number }) {
  const style = { color: PLATFORM[platform].color };
  if (platform === 'twitch') return <IconTwitch size={size} style={style} />;
  if (platform === 'youtube') return <IconYouTube size={size} style={style} />;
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

/** Round creator avatar: initials on the creator's tint, platform glyph in the corner. */
export function CreatorAvatar({ c, size = 48 }: { c: Creator; size?: number }) {
  const initials = c.displayName.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <span style={{ position: 'relative', display: 'inline-flex', flex: 'none' }}>
      <span
        aria-hidden="true"
        style={{
          width: size, height: size, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          background: `linear-gradient(135deg, color-mix(in oklab, ${c.color} 85%, white), color-mix(in oklab, ${c.color} 70%, black))`,
          color: '#fff', fontFamily: 'var(--ax-font-display)', fontWeight: 700, fontSize: size * 0.36,
          boxShadow: `0 0 0 2px var(--ax-surface-solid), 0 0 0 4px color-mix(in oklab, ${c.color} 45%, transparent)`,
        }}
      >
        {initials}
      </span>
      <span style={{ position: 'absolute', insetInlineEnd: -4, bottom: -4, background: 'var(--ax-surface-solid)', borderRadius: '50%', padding: 3, display: 'inline-flex', boxShadow: 'var(--ax-shadow-sm)' }}>
        <PlatformIcon platform={c.platform} size={size * 0.28} />
      </span>
    </span>
  );
}

export function CreatorName({ c, align = 'start' }: { c: Creator; align?: 'start' | 'end' | 'center' }) {
  return (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: align === 'end' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start', minWidth: 0 }}>
      <span className="ax-cluster" style={{ gap: 4, flexWrap: 'nowrap', maxWidth: '100%' }}>
        <span className="ax-text-truncate" style={{ fontWeight: 'var(--ax-weight-semibold)', color: 'var(--ax-text-strong)' }}>{c.displayName}</span>
        {c.verified && <IconVerified />}
      </span>
      <span style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>@{c.handle}</span>
    </span>
  );
}

/** Two-sided probability bar: side A share vs side B share (pm-AMM prices). */
export function OddsBar({ m, height = 10, showLabels = true }: { m: Market; height?: number; showLabels?: boolean }) {
  const a = m.priceA;
  const colA = m.b ? m.a.color : 'var(--ax-success-500)';
  const colB = m.b ? m.b.color : 'var(--ax-danger-500)';
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {showLabels && (
        <div className="ax-cluster" style={{ justifyContent: 'space-between', fontSize: 'var(--ax-text-xs)' }}>
          <span><b className="ax-num" style={{ color: 'var(--ax-text-strong)' }}>{pct(a)}</b> <span style={{ color: 'var(--ax-text-subtle)' }}>{sideLabel(m, 'a')}</span></span>
          <span><span style={{ color: 'var(--ax-text-subtle)' }}>{sideLabel(m, 'b')}</span> <b className="ax-num" style={{ color: 'var(--ax-text-strong)' }}>{pct(1 - a)}</b></span>
        </div>
      )}
      <div role="img" aria-label={`${sideLabel(m, 'a')} ${pct(a)}, ${sideLabel(m, 'b')} ${pct(1 - a)}`} style={{ display: 'flex', height, borderRadius: 'var(--ax-radius-pill)', overflow: 'hidden', background: 'var(--ax-surface-subtle)', gap: 2 }}>
        <span style={{ width: `${a * 100}%`, background: colA, transition: 'width .4s ease' }} />
        <span style={{ flex: 1, background: colB, transition: 'width .4s ease' }} />
      </div>
    </div>
  );
}

export function StatusBadge({ m }: { m: Market }) {
  const map: Record<Market['status'], [string, string]> = {
    live: ['ax-badge--accent ax-badge--solid', 'Live'],
    upcoming: ['ax-badge--neutral ax-badge--soft', 'Upcoming'],
    disputing: ['ax-badge--warning ax-badge--soft', 'Dispute window'],
    settled: ['ax-badge--neutral ax-badge--soft', 'Settled'],
    refunded: ['ax-badge--neutral ax-badge--soft', 'Refunded'],
  };
  const [cls, label] = map[m.status];
  return (
    <span className={`ax-badge ax-badge--pill ${cls}`}>
      {m.status === 'live' && <span className="ax-badge__dot" />}
      {label}
    </span>
  );
}

export function KindBadge({ m }: { m: Market }) {
  return <span className="ax-badge ax-badge--soft ax-badge--neutral ax-badge--pill">{KIND_LABEL[m.kind]}</span>;
}

export function Countdown({ m, now, style }: { m: Market; now: number | null; style?: CSSProperties }) {
  const target = m.status === 'upcoming' ? m.startTs : m.endTs;
  const left = now === null ? '—' : timeLeft(target, now);
  const urgent = now !== null && m.status === 'live' && target - now < 15 * 60_000;
  return (
    <span className="ax-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: 'var(--ax-font-mono)', fontSize: 'var(--ax-text-xs)', fontWeight: 600, color: urgent ? 'var(--ax-danger-500)' : 'var(--ax-text-muted)', ...style }}>
      <IconClock size={13} />
      {m.status === 'upcoming' ? `Starts in ${left}` : m.status === 'live' ? left : 'Closed'}
    </span>
  );
}

export function NotAffiliated() {
  return (
    <span className="ax-badge ax-badge--soft ax-badge--warning ax-badge--pill" title="These creators have not opted in. Demo market on public numbers.">
      Demo · not affiliated
    </span>
  );
}
