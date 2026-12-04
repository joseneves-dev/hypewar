'use client';
import Link from 'next/link';
import type { Market } from '../../hypewar/types';
import { compact, multiplier, usd } from '../../hypewar/format';
import { IconCoins, IconTrophy, IconUsers } from '../../hypewar/icons';
import { Countdown, CreatorAvatar, CreatorName, KindBadge, NotAffiliated, OddsBar, PlatformBadge, StatusBadge } from './Bits';

export function BattleCard({ m, now }: { m: Market; now: number | null }) {
  const settled = m.status === 'settled';
  const last = m.series[m.series.length - 1];
  return (
    <Link href={`/battles/${m.id}`} className="ax-card ax-card--interactive" style={{ margin: 0, display: 'flex', flexDirection: 'column', textDecoration: 'none', color: 'inherit', overflow: 'hidden' }}>
      {/* banner: tinted by both creators */}
      <div
        style={{
          position: 'relative', padding: 'var(--ax-space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)',
          background: `linear-gradient(120deg, color-mix(in oklab, ${m.a.color} 22%, transparent), transparent 55%, color-mix(in oklab, ${(m.b ?? m.a).color} 22%, transparent))`,
          borderBottom: '1px solid var(--ax-border)',
        }}
      >
        <div className="ax-cluster" style={{ justifyContent: 'space-between', gap: 'var(--ax-space-2)' }}>
          <span className="ax-cluster" style={{ gap: 'var(--ax-space-1)' }}>
            <StatusBadge m={m} />
            <KindBadge m={m} />
          </span>
          <Countdown m={m} now={now} />
        </div>

        {m.b ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)', alignItems: 'center', gap: 'var(--ax-space-3)' }}>
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--ax-space-2)', minWidth: 0, opacity: settled && m.winner !== 'a' ? 0.5 : 1 }}>
              <CreatorAvatar c={m.a} size={52} />
              <CreatorName c={m.a} align="center" />
            </span>
            <span style={{ fontFamily: 'var(--ax-font-display)', fontWeight: 700, fontSize: 'var(--ax-text-lg)', color: 'var(--ax-text-subtle)', letterSpacing: '.04em' }}>VS</span>
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--ax-space-2)', minWidth: 0, opacity: settled && m.winner !== 'b' ? 0.5 : 1 }}>
              <CreatorAvatar c={m.b} size={52} />
              <CreatorName c={m.b} align="center" />
            </span>
          </div>
        ) : (
          <div className="ax-cluster" style={{ gap: 'var(--ax-space-3)', flexWrap: 'nowrap' }}>
            <CreatorAvatar c={m.a} size={52} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <CreatorName c={m.a} />
              <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text)' }}>
                {m.metric} ≥ <b className="ax-num">{compact(m.threshold ?? 0)}</b>
                {last && <span style={{ color: 'var(--ax-text-subtle)' }}> · now <span className="ax-num">{compact(last.a)}</span></span>}
              </span>
            </span>
          </div>
        )}
      </div>

      <div className="ax-card__body" style={{ padding: 'var(--ax-space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)', flex: '1 1 auto' }}>
        <p style={{ margin: 0, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)', lineHeight: 1.45 }}>{m.question}</p>

        {settled ? (
          <div className="ax-cluster" style={{ gap: 'var(--ax-space-2)', fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-strong)', fontWeight: 600 }}>
            <IconTrophy size={16} style={{ color: 'var(--ax-warning-500)' }} />
            {m.winner === 'a' ? m.a.displayName : (m.b?.displayName ?? 'No')} won
          </div>
        ) : (
          <OddsBar m={m} />
        )}

        <div className="ax-cluster" style={{ justifyContent: 'space-between', marginTop: 'auto', paddingTop: 'var(--ax-space-3)', borderTop: '1px solid var(--ax-border)', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)', gap: 'var(--ax-space-2)' }}>
          <span className="ax-cluster" style={{ gap: 'var(--ax-space-3)' }}>
            <span className="ax-cluster" style={{ gap: 4 }}><IconCoins size={14} /><span className="ax-num">{usd(m.volume, 0)}</span></span>
            <span className="ax-cluster" style={{ gap: 4 }}><IconUsers size={14} /><span className="ax-num">{m.traders}</span></span>
            {!settled && m.status !== 'upcoming' && (
              <span className="ax-num" title="Payout per $1 on the favourite">{multiplier(Math.max(m.priceA, 1 - m.priceA)).toFixed(2)}x</span>
            )}
          </span>
          <span className="ax-cluster" style={{ gap: 'var(--ax-space-1)' }}>
            {!m.affiliated && <NotAffiliated />}
            <PlatformBadge platform={m.platform} />
          </span>
        </div>
      </div>
    </Link>
  );
}
