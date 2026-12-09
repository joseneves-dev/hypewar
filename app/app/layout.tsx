/*
 * Hypewar root layout. Theme is fixed: dark + the Hypewar "hype" accent, set
 * statically on <html> (no theme switcher). A tiny inline script clears settings
 * left in localStorage by the template's old customizer (ax:*), which could
 * otherwise restyle the page with no way to undo it.
 */
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Bricolage_Grotesque, Inter, JetBrains_Mono, Unbounded } from 'next/font/google';
import { SolanaProviders } from '../src/components/hypewar/SolanaProviders';
import '../src/styles/app.css';
import '../src/styles/hypewar.css';
import '../src/styles/hypewar-shell.css';

const CLEAR_OLD_SETTINGS =
  "try{Object.keys(localStorage).forEach(function(k){if(k.indexOf('ax:')===0)localStorage.removeItem(k)});" +
  // Beta strip dismissed before (BetaBanner.tsx): hide it before the first paint, no flash.
  "if(localStorage.getItem('hw:beta-v1'))document.documentElement.setAttribute('data-hw-beta-off','')}catch(e){}";

// Fonts are downloaded at build time and served from this site: no render-blocking stylesheet from Google, and visitors'
// addresses never reach Google. Each sets a CSS variable that the font tokens use (styles/tokens/_recipes.css, hypewar.css).
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--hw-font-inter' });
const bricolage = Bricolage_Grotesque({ subsets: ['latin'], display: 'swap', axes: ['opsz'], variable: '--hw-font-bricolage' });
const unbounded = Unbounded({ subsets: ['latin'], display: 'swap', variable: '--hw-font-unbounded' });
const mono = JetBrains_Mono({ subsets: ['latin'], display: 'swap', variable: '--hw-font-jetbrains' });

export const metadata: Metadata = {
  metadataBase: new URL('https://www.hypewar.fun'),
  openGraph: { siteName: 'Hypewar', type: 'website', title: 'Hypewar — creator battles on Solana', description: 'Who will outhype who? Pick a side in real Twitch streamer battles.' },
  twitter: { card: 'summary_large_image' },
  title: {
    default: 'Hypewar — creator battles on Solana',
    template: '%s · Hypewar',
  },
  description:
    'Hypewar — prediction markets on creator battles. Pick a side, settled on-chain with public evidence. Who will outhype who?',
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
    <html lang="en" dir="ltr" className={`${inter.variable} ${bricolage.variable} ${unbounded.variable} ${mono.variable}`} data-ax-theme="dark" data-ax-accent="hype" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CLEAR_OLD_SETTINGS }} />
      </head>
      <body>
        <SolanaProviders>{children}</SolanaProviders>
      </body>
    </html>
  );
}
