import { ImageResponse } from 'next/og';
import { getBattleSummary } from '../../../../src/hypewar/battleSummary';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Hypewar battle';
export const revalidate = 60;

const BG = 'linear-gradient(135deg, #0A0C11 0%, #1a0f2e 55%, #0b1c2c 100%)';
const PINK = '#ec4899';
const VIOLET = '#a78bfa';
const CYAN = '#38bdf8';

function Avatar({ src, color }: { src?: string; color: string }) {
  return src
    ? <img src={src} width={168} height={168} style={{ borderRadius: 999, border: `6px solid ${color}` }} />
    : <div style={{ width: 168, height: 168, borderRadius: 999, background: color }} />;
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getBattleSummary(id);
  const fmt = (x: number | null) => (x === null ? '—' : x.toLocaleString('en-US'));
  const chip = !s ? '' : s.state === 'live' ? 'LIVE NOW' : s.state === 'upcoming' ? 'STARTS SOON' : s.state === 'settled' ? (s.goLive || s.groupOf ? `SETTLED · ${(s.winner ?? '').toUpperCase()}` : `SETTLED · ${s.winner ?? ''} WON`) : 'SETTLING ON SOLANA';
  const chipColor = s?.state === 'live' ? '#ef4444' : s?.state === 'settled' ? '#22c55e' : '#f59e0b';

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: BG, color: '#fff', padding: '48px 64px', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', fontSize: 40, fontWeight: 800, letterSpacing: 2 }}>
            <span style={{ color: PINK }}>HYPE</span><span style={{ color: VIOLET }}>WAR</span>
          </div>
          {s && <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, color: chipColor, border: `3px solid ${chipColor}`, borderRadius: 999, padding: '8px 22px' }}>{chip}</div>}
        </div>

        {!s ? (
          <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center', fontSize: 64, fontWeight: 800 }}>Who will outhype who?</div>
        ) : s.b ? (
          <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'space-around' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <Avatar src={s.a.image} color={VIOLET} />
              <div style={{ display: 'flex', fontSize: 40, fontWeight: 800 }}>{s.a.displayName}</div>
              <div style={{ display: 'flex', fontSize: 52, fontWeight: 800, color: VIOLET }}>{fmt(s.scoreA)}</div>
            </div>
            <div style={{ display: 'flex', fontSize: 96, fontWeight: 900, color: PINK }}>VS</div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <Avatar src={s.b.image} color={CYAN} />
              <div style={{ display: 'flex', fontSize: 40, fontWeight: 800 }}>{s.b.displayName}</div>
              <div style={{ display: 'flex', fontSize: 52, fontWeight: 800, color: CYAN }}>{fmt(s.scoreB)}</div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center', gap: 56 }}>
            <Avatar src={s.a.image} color={VIOLET} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', fontSize: 48, fontWeight: 800 }}>{s.a.displayName}</div>
              <div style={{ display: 'flex', fontSize: 64, fontWeight: 900, color: PINK }}>{s.groupOf ? `Top peak of ${s.groupOf}?` : s.goLive ? 'Goes live?' : `Over ${fmt(s.line ?? null)}?`}</div>
              <div style={{ display: 'flex', fontSize: 34, color: '#cbd5e1' }}>{s.goLive ? (s.liveNow ? 'Live now' : 'Offline for now') : `${s.peak ? 'Peak so far' : 'Gained so far'}: ${fmt(s.scoreA)}`}</div>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {s && <div style={{ display: 'flex', fontSize: 30, color: '#e2e8f0' }}>{s.question}</div>}
          <div style={{ display: 'flex', fontSize: 24, color: '#94a3b8' }}>{s ? s.unit.toUpperCase() + ' · ' : ''}Test tokens · Not affiliated with Twitch or streamers</div>
        </div>
      </div>
    ),
    // ImageResponse defaults to "immutable, 1 year": a preview would show LIVE NOW long after the battle settled.
    // A minute instead; the plain image (the API didn't answer) isn't kept at all.
    { ...size, headers: { 'cache-control': s ? 'public, max-age=60, s-maxage=60, stale-while-revalidate=300' : 'no-store' } },
  );
}
