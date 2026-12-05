'use client';
/*
 * Top strip on every page: this is a beta on Solana devnet and the money is play money.
 * Visitors from social media don't know what "devnet" means, and the header shows a balance.
 * Dismissible; the choice is remembered (hw:beta-v1). app/layout.tsx sets html[data-hw-beta-off]
 * before the first paint, so a dismissed strip never flashes.
 */
import Link from 'next/link';

export const BETA_KEY = 'hw:beta-v1';

export function BetaBanner() {
  const dismiss = () => {
    try { localStorage.setItem(BETA_KEY, '1'); } catch { /* private mode: hide for this page only */ }
    document.documentElement.setAttribute('data-hw-beta-off', '');
    document.querySelector<HTMLElement>('.hw-nav__logo')?.focus(); // the × disappears: don't drop keyboard focus to <body>
  };
  return (
    <div className="hw-beta" role="note" aria-label="Beta notice">
      <div className="hw-beta__inner">
        <span className="hw-beta__pill">BETA</span>
        <span className="hw-beta__text hw-beta__text--long">Solana devnet · Free test tokens with no cash value — they can’t be bought or cashed out · Not affiliated with Twitch</span>
        <Link href="/#hw-how-title" className="hw-beta__text hw-beta__text--short">Test tokens only · no cash value</Link>
        <Link href="/#hw-how-title" className="hw-beta__link">How it works →</Link>
        <button type="button" className="hw-beta__close" onClick={dismiss} aria-label="Hide this notice">×</button>
      </div>
    </div>
  );
}
