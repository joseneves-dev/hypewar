/*
 * Terms & notice — plain words, kept in line with what the code actually does (what's stored, where).
 * If the API or the wallet code changes what it keeps, update "What we keep" here.
 */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconShield } from '../../hypewar/icons';
import '../../styles/hypewar-screens.css';

const UPDATED = '5 December 2026';
/** How streamers (or anyone) reach us, e.g. to remove a battle. */
const CONTACT = { label: 'hello@hypewar.fun', href: 'mailto:hello@hypewar.fun' };

const SECTIONS: { title: string; body: ReactNode }[] = [
  {
    title: 'Test tokens only',
    body: <>
      Hypewar is a beta running on Solana <b>devnet</b>, Solana’s test network. The mUSDC and SOL you get from the faucet are
      test tokens with <b>no cash value</b>: they can’t be bought, sold or cashed out, and Hypewar never asks you to pay for
      anything. Devnet can be reset, so balances and battles may disappear. Never send real (mainnet) tokens to a Hypewar address.
    </>,
  },
  {
    title: 'Not affiliated with Twitch or the streamers',
    body: <>
      Hypewar is not affiliated with, endorsed or sponsored by Twitch or by the streamers in its battles. Stream numbers come
      from Twitch’s public API; names and pictures are shown only to say who a battle is about. Twitch is a trademark of
      Twitch Interactive, Inc.
    </>,
  },
  {
    title: 'How results are decided',
    body: <>
      Results are settled automatically from readings of the Twitch API. Every raw response is kept as a public file with its
      fingerprint (SHA-256), and the start and end readings’ fingerprints are also posted on Solana, so anyone can check them —
      see <Link href="/verify">how results are verified</Link>.
      If the data has gaps or a tie, the battle goes to review and the result is set by hand, with the reason recorded. Mistakes
      can happen; a battle may be corrected or cancelled.
    </>,
  },
  {
    title: 'Your wallet',
    body: <>
      Connecting a wallet only shares its public address. <b>Play now</b> creates a guest wallet in your browser: its key is
      stored in this browser only (clearing site data loses it; you can copy it from the wallet menu). We never see your keys.
      Your bets are Solana transactions, which are public.
    </>,
  },
  {
    title: 'What we keep',
    body: <>
      <b>On our server:</b> faucet requests (wallet address, IP address and time, to limit how often the faucet can be used);
      the Twitch readings and raw responses used as evidence; and, for the Stats page, a copy of the public Solana transactions
      on our markets (wallet address and mUSDC amount). <b>In your browser:</b> the guest wallet key, what you staked and were
      paid on each battle (so “My bets” can show it), whether a guest wallet already got test funds, which wallet app you last
      connected, and whether you closed the beta notice. No ads, no analytics or tracking cookies. <b>Other services</b> see
      your IP address when the page loads from them: our hosts (Vercel, Railway — standard request logs), Google Fonts,
      Solana’s public devnet servers (balances and bets) and Twitch (streamer pictures).
    </>,
  },
  {
    title: 'Streamers',
    body: <>
      If you’re a streamer and want battles about you removed, email us at{' '}
      <a href={CONTACT.href}>{CONTACT.label}</a> and we’ll take them down.
    </>,
  },
  {
    title: 'As is',
    body: <>
      Hypewar is an experiment, provided as is, without guarantees. It may break, change or stop at any time.
    </>,
  },
];

export function TermsPage() {
  return (
    <div className="hx-page">
      <header className="hx-pagehead">
        <span className="hx-pagehead__eyebrow"><IconShield size={14} /> Beta on Solana devnet</span>
        <h1 className="hx-pagehead__title">Terms &amp; notice</h1>
        <p className="hx-pagehead__sub">The short version: test tokens with no cash value, not affiliated with Twitch, results checkable by anyone. Last updated {UPDATED}.</p>
      </header>
      <div className="ax-card">
        <div className="ax-card__body hw-terms">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2>{s.title}</h2>
              <p>{s.body}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
