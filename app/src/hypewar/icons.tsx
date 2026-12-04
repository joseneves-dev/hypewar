/* Hypewar inline icons — 24x24, stroke = currentColor (Vireo icon contract). */
import type { CSSProperties, ReactNode } from 'react';

function I({ children, size = 16, style, className }: { children: ReactNode; size?: number; style?: CSSProperties; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
      {children}
    </svg>
  );
}
type P = { size?: number; style?: CSSProperties; className?: string };

export const IconSwords = (p: P) => (<I {...p}><path d="M14.5 17.5l-11 -11v-3h3l11 11" /><path d="M13 19l6 -6" /><path d="M16 16l4 4" /><path d="M19 21l2 -2" /><path d="M9.5 6.5l4 -4h3v3l-4 4" /><path d="M5 14l-2 2" /><path d="M6.5 15.5l-2 2l2 2l2 -2" /></I>);
export const IconFlame = (p: P) => (<I {...p}><path d="M12 12c2 -2.96 0 -7 -1 -8c0 3.038 -1.773 4.741 -3 6c-1.226 1.26 -2 3.24 -2 5a6 6 0 1 0 12 0c0 -1.532 -1.056 -3.94 -2 -5c-1.786 3 -2.791 3 -4 2z" /></I>);
export const IconClock = (p: P) => (<I {...p}><path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" /><path d="M12 7v5l3 3" /></I>);
export const IconUsers = (p: P) => (<I {...p}><path d="M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0" /><path d="M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /><path d="M21 21v-2a4 4 0 0 0 -3 -3.85" /></I>);
export const IconCoins = (p: P) => (<I {...p}><path d="M9 14c0 1.657 2.686 3 6 3s6 -1.343 6 -3s-2.686 -3 -6 -3s-6 1.343 -6 3" /><path d="M9 14v4c0 1.656 2.686 3 6 3s6 -1.344 6 -3v-4" /><path d="M3 6c0 1.072 1.144 2.062 3 2.598s4.144 .536 6 0c1.856 -.536 3 -1.526 3 -2.598c0 -1.072 -1.144 -2.062 -3 -2.598s-4.144 -.536 -6 0c-1.856 .536 -3 1.526 -3 2.598" /><path d="M3 6v10c0 .888 .772 1.45 2 2" /><path d="M3 11c0 .888 .772 1.45 2 2" /></I>);
export const IconTrophy = (p: P) => (<I {...p}><path d="M8 21l8 0" /><path d="M12 17l0 4" /><path d="M7 4l10 0" /><path d="M17 4v8a5 5 0 0 1 -10 0v-8" /><path d="M5 9m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /><path d="M19 9m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /></I>);
export const IconShield = (p: P) => (<I {...p}><path d="M11.46 20.846a12 12 0 0 1 -7.96 -14.846a12 12 0 0 0 8.5 -3a12 12 0 0 0 8.5 3a12 12 0 0 1 -.09 7.06" /><path d="M15 19l2 2l4 -4" /></I>);
export const IconPlus = (p: P) => (<I {...p}><path d="M12 5l0 14" /><path d="M5 12l14 0" /></I>);
export const IconWallet = (p: P) => (<I {...p}><path d="M17 8v-3a1 1 0 0 0 -1 -1h-10a2 2 0 0 0 0 4h12a1 1 0 0 1 1 1v3m0 4v3a1 1 0 0 1 -1 1h-12a2 2 0 0 1 -2 -2v-12" /><path d="M20 12v4h-4a2 2 0 0 1 0 -4h4" /></I>);
export const IconExternal = (p: P) => (<I {...p}><path d="M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6" /><path d="M11 13l9 -9" /><path d="M15 4h5v5" /></I>);
export const IconCheck = (p: P) => (<I {...p}><path d="M5 12l5 5l10 -10" /></I>);
export const IconInfo = (p: P) => (<I {...p}><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" /><path d="M12 9h.01" /><path d="M11 12h1v4h1" /></I>);
export const IconBolt = (p: P) => (<I {...p}><path d="M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11" /></I>);
export const IconFile = (p: P) => (<I {...p}><path d="M14 3v4a1 1 0 0 0 1 1h4" /><path d="M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2" /><path d="M9 15l2 2l4 -4" /></I>);
export const IconVerified = (p: P) => (
  <svg viewBox="0 0 24 24" width={p.size ?? 14} height={p.size ?? 14} fill="none" stroke="var(--ax-accent)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-label="Verified creator" role="img" style={{ flex: 'none', ...p.style }}>
    <path d="M5 7.2a2.2 2.2 0 0 1 2.2 -2.2h1a2.2 2.2 0 0 0 1.55 -.64l.7 -.7a2.2 2.2 0 0 1 3.12 0l.7 .7c.412 .41 .97 .64 1.55 .64h1a2.2 2.2 0 0 1 2.2 2.2v1c0 .58 .23 1.138 .64 1.55l.7 .7a2.2 2.2 0 0 1 0 3.12l-.7 .7a2.2 2.2 0 0 0 -.64 1.55v1a2.2 2.2 0 0 1 -2.2 2.2h-1a2.2 2.2 0 0 0 -1.55 .64l-.7 .7a2.2 2.2 0 0 1 -3.12 0l-.7 -.7a2.2 2.2 0 0 0 -1.55 -.64h-1a2.2 2.2 0 0 1 -2.2 -2.2v-1a2.2 2.2 0 0 0 -.64 -1.55l-.7 -.7a2.2 2.2 0 0 1 0 -3.12l.7 -.7a2.2 2.2 0 0 0 .64 -1.55v-1" />
    <path d="M9 12l2 2l4 -4" />
  </svg>
);

/** Platform glyphs (simplified, original drawings). */
export const IconTwitch = (p: P) => (<I {...p}><path d="M21 2h-18v16h5v4l4 -4h5l4 -4z" /><path d="M11 11v-4" /><path d="M16 11v-4" /></I>);
export const IconYouTube = (p: P) => (<I {...p}><path d="M2 8a4 4 0 0 1 4 -4h12a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h-12a4 4 0 0 1 -4 -4v-8z" /><path d="M10 9l5 3l-5 3z" /></I>);
export const IconInstagram = (p: P) => (<I {...p}><path d="M4 8a4 4 0 0 1 4 -4h8a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h-8a4 4 0 0 1 -4 -4z" /><path d="M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" /><path d="M16.5 7.5v.01" /></I>);
/** Short-video app glyph — a generic music-note mark (original drawing, not a brand logo). */
export const IconTikTok = (p: P) => (<I {...p}><path d="M9 17a3 3 0 1 1 -3 -3" /><path d="M9 17v-13h4a4 4 0 0 0 4 4h1" /><path d="M13 4v3" /></I>);

/* Arena / hype icons (own drawings, 24x24 stroke). */
export const IconTrendUp = (p: P) => (<I {...p}><path d="M3 17l6 -6l4 4l8 -8" /><path d="M14 7h7v7" /></I>);
export const IconTrendDown = (p: P) => (<I {...p}><path d="M3 7l6 6l4 -4l8 8" /><path d="M21 10v7h-7" /></I>);
export const IconEye = (p: P) => (<I {...p}><path d="M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" /><path d="M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6" /></I>);
export const IconCrown = (p: P) => (<I {...p}><path d="M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4z" /></I>);
export const IconRocket = (p: P) => (<I {...p}><path d="M4 13a8 8 0 0 1 7 7a6 6 0 0 0 3 -5a9 9 0 0 0 6 -8a3 3 0 0 0 -3 -3a9 9 0 0 0 -8 6a6 6 0 0 0 -5 3" /><path d="M7 14a6 6 0 0 0 -3 6a6 6 0 0 0 6 -3" /><path d="M15 9m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /></I>);
export const IconArrowRight = (p: P) => (<I {...p}><path d="M5 12l14 0" /><path d="M13 18l6 -6" /><path d="M13 6l6 6" /></I>);
export const IconSparkles = (p: P) => (<I {...p}><path d="M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z" /></I>);
export const IconHourglass = (p: P) => (<I {...p}><path d="M6.5 7h11" /><path d="M6.5 17h11" /><path d="M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1z" /><path d="M6 4v2a6 6 0 1 0 12 0v-2a1 1 0 0 0 -1 -1h-10a1 1 0 0 0 -1 1z" /></I>);
export const IconMedal = (p: P) => (<I {...p}><path d="M12 4v3m-4 -3l2 4m6 -4l-2 4" /><path d="M12 15m-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0" /><path d="M12 13l1 2h2l-1.5 1.5l.5 2l-2 -1l-2 1l.5 -2l-1.5 -1.5h2z" /></I>);
