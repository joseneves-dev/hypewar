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
import { IconFlame, IconPlus, IconShield, IconWallet } from '../../hypewar/icons';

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
  { href: '/portfolio', label: 'My bets', icon: <IconWallet size={18} />, match: (p) => p.startsWith('/portfolio') },
  { href: '/verify', label: 'Creators', icon: <IconShield size={18} />, match: (p) => p.startsWith('/verify') },
];

function Logo() {
  return (
    <Link href="/" className="hw-nav__logo" aria-label="Hypewar home">
      <svg viewBox="0 0 32 32" width={30} height={30} aria-hidden="true">
        <defs><linearGradient id="hwnav-mk" x1={2} y1={4} x2={30} y2={28} gradientUnits="userSpaceOnUse"><stop stopColor="#8B5CF6" /><stop offset="0.5" stopColor="#FF3D8E" /><stop offset="1" stopColor="#F59E0B" /></linearGradient></defs>
        <rect x={2} y={2} width={28} height={28} rx={9} fill="url(#hwnav-mk)" />
        <path d="M8 10l6 6l-6 6" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M24 10l-6 6l6 6" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <circle cx={16} cy={16} r={1.6} fill="#fff" />
      </svg>
      <span className="hw-nav__word">HYPEWAR</span>
    </Link>
  );
}

function NavLinks({ variant }: { variant: 'top' | 'tabs' }) {
  const path = usePathname() || '/';
  const filter = useSearchParams()?.get('filter') ?? null;
  const items = variant === 'tabs' ? [...NAV.slice(0, 3), { href: '/create', label: 'Start', icon: <IconPlus size={18} />, match: (p: string) => p.startsWith('/create') }, NAV[3]] : NAV;
  return (
    <>
      {items.map((n) => {
        const on = n.match(path, filter);
        return (
          <Link key={n.label} href={n.href} className={variant === 'top' ? `hw-nav__link${on ? ' is-on' : ''}` : `hw-tabs__item${on ? ' is-on' : ''}`} aria-current={on ? 'page' : undefined}>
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
          <Link href="/verify">For creators</Link>
          <a href="https://github.com/joseneves-dev/hypewar" target="_blank" rel="noreferrer">GitHub</a>
          <a href="https://predict-pm-amm.dev" target="_blank" rel="noreferrer">Powered by pm-AMM</a>
        </span>
      </footer>

      <nav className="hw-tabs" aria-label="Main (mobile)">
        <Suspense fallback={null}><NavLinks variant="tabs" /></Suspense>
      </nav>
    </>
  );
}

export default HypeShell;
