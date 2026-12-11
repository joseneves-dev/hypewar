'use client';
/*
 * Hypewar app shell — replaces Vireo's admin layout (sidebar + utility header).
 * Desktop: sticky top nav (logo · links · Start a battle · wallet).
 * Mobile: compact top bar (logo · wallet) + bottom tab bar.
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { WalletBar } from './WalletBar';
import { BetaBanner } from './BetaBanner';
import { IconCoins, IconFlame, IconPlus, IconWallet } from '../../hypewar/icons';

type NavItem = { href: string; label: string; icon: ReactNode; match: (path: string, filter: string | null) => boolean };

const LiveDotIcon = ({ size = 18 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
    <circle cx="12" cy="12" r="3" fill="currentColor" />
    <path d="M7.05 7.05a7 7 0 0 0 0 9.9M16.95 7.05a7 7 0 0 1 0 9.9M4.22 4.22a11 11 0 0 0 0 15.56M19.78 4.22a11 11 0 0 1 0 15.56" strokeLinecap="round" />
  </svg>
);

const NAV: NavItem[] = [
  { href: '/', label: 'Battles', icon: <IconFlame size={18} />, match: (p, f) => p === '/' && f !== 'live' || p.startsWith('/battles') },
  { href: '/?filter=live#arena', label: 'Live', icon: <LiveDotIcon />, match: (p, f) => p === '/' && f === 'live' },
  { href: '/portfolio', label: 'My picks', icon: <IconWallet size={18} />, match: (p) => p.startsWith('/portfolio') },
  { href: '/stats', label: 'Stats', icon: <IconCoins size={18} />, match: (p) => p.startsWith('/stats') }, // in the mobile tabs too
];

const CREATE: NavItem = { href: '/create', label: 'Create', icon: <IconPlus size={18} />, match: (p) => p.startsWith('/create') };

function Logo() {
  return (
    <Link href="/" className="hw-nav__logo" aria-label="Hypewar home">
      {/* Split Bolt mark: two halves (the two sides) split by a lightning seam */}
      <img src="/brand/hypewar-mark.svg" width={30} height={30} alt="" aria-hidden="true" />
      <span className="hw-nav__word">HYPEWAR</span>
    </Link>
  );
}

function NavLinks({ variant }: { variant: 'top' | 'tabs' }) {
  const path = usePathname() || '/';
  const filter = useSearchParams()?.get('filter') ?? null;
  // Mobile tabs: Start a battle sits in the middle (the desktop bar has its own button for it).
  const items = variant === 'tabs' ? [...NAV.slice(0, 2), CREATE, ...NAV.slice(2)] : NAV;
  return (
    <>
      {items.map((n) => {
        const on = n.match(path, filter);
        return (
          // My picks loads the pm-AMM SDK: no prefetch in idle time on every page (hovering it still prefetches).
          <Link key={n.label} href={n.href} prefetch={n.href === '/portfolio' ? false : undefined} className={variant === 'top' ? `hw-nav__link${on ? ' is-on' : ''}` : `hw-tabs__item${on ? ' is-on' : ''}`} aria-current={on ? 'page' : undefined}>
            {variant === 'tabs' && n.icon}
            {variant === 'top' && n.label === 'Live' && <span className="hw-nav__live" aria-hidden="true" />}
            <span>{n.label}</span>
          </Link>
        );
      })}
    </>
  );
}

export function HypeShell({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="ax-ambient" aria-hidden="true"><i></i></div>
      <a href="#hw-main" className="hw-skip">Skip to content</a>
      <BetaBanner />
      <header className="hw-nav" role="banner">
        <div className="hw-nav__inner">
          <Logo />
          <nav className="hw-nav__links" aria-label="Main">
            <Suspense fallback={null}><NavLinks variant="top" /></Suspense>
          </nav>
          <span className="hw-nav__spacer" />
          <Link href="/create" className="ax-btn ax-btn--secondary ax-btn--sm hw-nav__start">
            <IconPlus className="ax-btn__icon" />
            <span className="ax-btn__label">Start a battle</span>
          </Link>
          <WalletBar />
        </div>
      </header>

      <main className="hw-main" id="hw-main">{children}</main>

      <footer className="hw-foot">
        <span>© 2026 Hypewar · Solana devnet · test tokens only</span>
        <span className="hw-foot__links">
          <Link href="/stats">Stats</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/contact">Contact</Link>
          <a href="https://x.com/hypewarfun" target="_blank" rel="noreferrer">Follow on X</a>
          <a href="https://predict-pm-amm.dev" target="_blank" rel="noreferrer">Powered by pm-AMM</a>
        </span>
      </footer>

      <nav className="hw-tabs" aria-label="Main (mobile)">
        <Suspense fallback={null}><NavLinks variant="tabs" /></Suspense>
      </nav>
    </>
  );
}
