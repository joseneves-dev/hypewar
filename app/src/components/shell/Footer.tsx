/*
 * Vireo Next.js — Footer (1:1 with partials/footer.html).
 * Server component (no interactivity); uses next/link for nav.
 */
import Link from 'next/link';

export function Footer() {
  return (
    <footer className="ax-footer">
      <div className="ax-footer__left">
        <span className="ax-footer__copy">© 2026 Hypewar</span>
        <span className="ax-footer__sep" aria-hidden="true">·</span>
        <span className="ax-footer__version ax-mono">Solana devnet · test tokens only</span>
      </div>
      <nav className="ax-footer__links" aria-label="Footer">
        <Link className="ax-footer__link" href="/verify">For creators</Link>
        <a className="ax-footer__link" href="https://github.com/joseneves-dev/hypewar" target="_blank" rel="noreferrer">GitHub</a>
        <a className="ax-footer__link" href="https://predict-pm-amm.dev" target="_blank" rel="noreferrer">Powered by pm-AMM</a>
      </nav>
    </footer>
  );
}

export default Footer;
