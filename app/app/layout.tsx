/*
 * Hypewar root layout. Theme is fixed: dark + the Hypewar "hype" accent, set
 * statically on <html> (no theme switcher). A tiny inline script clears settings
 * left in localStorage by the template's old customizer (ax:*), which could
 * otherwise restyle the page with no way to undo it.
 */
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { SolanaProviders } from '../src/components/hypewar/SolanaProviders';
import '../src/styles/app.css';
import '../src/styles/hypewar.css';
import '../src/styles/hypewar-shell.css';

const CLEAR_OLD_SETTINGS =
  "try{Object.keys(localStorage).forEach(function(k){if(k.indexOf('ax:')===0)localStorage.removeItem(k)});" +
  // Beta strip dismissed before (BetaBanner.tsx): hide it before the first paint, no flash.
  "if(localStorage.getItem('hw:beta-v1'))document.documentElement.setAttribute('data-hw-beta-off','')}catch(e){}";

export const metadata: Metadata = {
  metadataBase: new URL('https://www.hypewar.fun'),
  openGraph: { siteName: 'Hypewar', type: 'website', title: 'Hypewar — creator battles on Solana', description: 'Who will outhype who? Pick a side in real Twitch streamer battles with free test money. Odds by pm-AMM, settled on Solana from official Twitch data.' },
  twitter: { card: 'summary_large_image' },
  title: {
    default: 'Hypewar — creator battles on Solana',
    template: '%s · Hypewar',
  },
  description:
    'Hypewar — prediction markets on creator battles. Back your streamer, settle on-chain with public evidence. Who will outhype who?',
  icons: { icon: '/favicon.svg' },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0A0C11' },
    { media: '(prefers-color-scheme: light)', color: '#0A0C11' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr" data-ax-theme="dark" data-ax-accent="hype" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CLEAR_OLD_SETTINGS }} />
        {/* Google Fonts — Inter (sans) · Bricolage Grotesque (display) · Unbounded (hype/wordmark) · JetBrains Mono (mono) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700;12..96,800&family=Unbounded:wght@600;700;800;900&family=JetBrains+Mono:wght@500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <SolanaProviders>{children}</SolanaProviders>
      </body>
    </html>
  );
}
