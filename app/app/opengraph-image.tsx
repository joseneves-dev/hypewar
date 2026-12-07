import { ImageResponse } from 'next/og';

// Link-preview image for every page without its own (battle pages draw their live matchup instead).
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Hypewar: who will outhype who?';

const BG = 'linear-gradient(135deg, #0A0C11 0%, #1a0f2e 55%, #0b1c2c 100%)';
const PINK = '#ec4899';
const VIOLET = '#a78bfa';
const CYAN = '#38bdf8';

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: BG, color: '#fff', padding: '56px 72px', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', fontSize: 44, fontWeight: 800, letterSpacing: 2 }}>
          <span style={{ color: PINK }}>HYPE</span><span style={{ color: VIOLET }}>WAR</span>
        </div>
        <div style={{ display: 'flex', flex: 1, flexDirection: 'column', justifyContent: 'center', gap: 24 }}>
          <div style={{ display: 'flex', fontSize: 96, fontWeight: 900, lineHeight: 1.05 }}>
            Who will <span style={{ color: PINK, margin: '0 22px' }}>outhype</span> who?
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 40, color: '#e2e8f0' }}>
            <span>Pick a side in real Twitch streamer battles.</span>
            <span style={{ color: CYAN }}>Peak viewers tonight · followers gained this week</span>
          </div>
        </div>
        <div style={{ display: 'flex', fontSize: 26, color: '#94a3b8' }}>hypewar.fun · Test tokens · Not affiliated with Twitch or streamers</div>
      </div>
    ),
    size,
  );
}
