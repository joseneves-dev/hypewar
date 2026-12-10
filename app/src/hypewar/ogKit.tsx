/* Shared look for the link-preview images (next/og): battle card and "I called it" card. */
export const OG_SIZE = { width: 1200, height: 630 };
export const OG_BG = 'linear-gradient(135deg, #0A0C11 0%, #1a0f2e 55%, #0b1c2c 100%)';
export const PINK = '#ec4899';
export const VIOLET = '#a78bfa';
export const CYAN = '#38bdf8';

export function Avatar({ src, color, size = 168 }: { src?: string; color: string; size?: number }) {
  return src
    ? <img src={src} width={size} height={size} style={{ borderRadius: 999, border: `6px solid ${color}` }} />
    : <div style={{ width: size, height: size, borderRadius: 999, background: color }} />;
}

export function Wordmark() {
  return (
    <div style={{ display: 'flex', fontSize: 40, fontWeight: 800, letterSpacing: 2 }}>
      <span style={{ color: PINK }}>HYPE</span><span style={{ color: VIOLET }}>WAR</span>
    </div>
  );
}

export function Chip({ text, color }: { text: string; color: string }) {
  return <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, color, border: `3px solid ${color}`, borderRadius: 999, padding: '8px 22px' }}>{text}</div>;
}

export const OG_FOOTNOTE = 'Test tokens · Not affiliated with Twitch or streamers';

/** ImageResponse defaults to "immutable, 1 year": a preview would keep showing a stale state. A minute instead (10 s
 *  when `short`: a state about to change, like a call card before the battle is settled); the plain image (the API
 *  didn't answer) isn't kept at all. */
export const ogCache = (ok: boolean, short = false) => ({
  'cache-control': !ok ? 'no-store' : short ? 'public, max-age=0, s-maxage=10, stale-while-revalidate=10' : 'public, max-age=60, s-maxage=60, stale-while-revalidate=300',
});
