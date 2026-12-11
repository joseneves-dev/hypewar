'use client';
/* Hypewar — battle page as an arena: scoreboard hero, bet slip, race chart, hype meter, trust panel, crowd feed. */
import '../../styles/hypewar-screens.css';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Scoreboard } from '../../components/hypewar/Scoreboard';
import { BetSlip } from '../../components/hypewar/BetSlip';
import { HypeFeed, HypeMeter, RaceChart, TrustPanel } from '../../components/hypewar/ArenaPanels';
import { IconArrowLeft } from '../../components/hypewar/ArenaKit';
import { useNow } from '../../hypewar/useNow';
import { useChainMarket } from '../../hypewar/useChainMarket';
import { useChainPrices } from '../../hypewar/useChainPrices';
import { useRealBattle } from '../../hypewar/realBattles';
import { CreatorNote, ModelOdds } from '../../components/hypewar/ModelOdds';
import { ShareBattle } from '../../components/hypewar/ShareBattle';
import { mailto } from '../../hypewar/contact';
import { battleUrl } from '../../hypewar/share';
import type { Market, Side, Trade } from '../../hypewar/types';

/** fallback: shown above the loading line until the live battle arrives (server-rendered heading).
 *  about: server-rendered text under the arena ("About this battle"), there with or without JavaScript. */
export function BattleDetail({ id, fallback, about }: { id: string; fallback?: ReactNode; about?: ReactNode }) {
  const isReal = id.startsWith('tw-');
  const real = useRealBattle(isReal ? id : '', 15_000);
  const m = isReal ? real.market ?? undefined : undefined;
  const now = useNow();
  if (isReal && real.loading && !m) {
    return (
      <>
        {fallback}
        <p style={{ padding: 24, color: 'var(--ax-text-muted)' }}>{real.unreachable ? 'Can’t reach Hypewar right now. Trying again…' : 'Loading live battle…'}</p>
        {about}
      </>
    );
  }
  if (!m) {
    return (
      <>
        <h1 style={{ margin: 0 }}>Battle not found</h1>
        <p>That battle doesn’t exist. <Link href="/">Back to battles</Link></p>
      </>
    );
  }
  return <Arena m={m} now={now} about={about} />;
}

function Arena({ m: demo, now, about }: { m: Market; now: number | null; about?: ReactNode }) {
  // Real devnet market (if this battle was seeded): live price replaces the demo price.
  // The price only moves while trading is open: 10 s while live, 60 s before/after (to catch the resolve),
  // and one read once settled (the status change re-reads it).
  const chainMs = demo.status === 'live' ? 10_000 : demo.status === 'settled' || demo.status === 'refunded' ? null : 60_000;
  const chain = useChainMarket(demo, chainMs);
  // The browser couldn't read Solana (the public devnet RPC is busy, some phone networks): use the price the site's API
  // reads (the one on the home cards) instead of the 50/50 placeholder. Not fetched while the chain read works.
  const apiPriced = useChainPrices(useMemo(() => (chain.live ? [] : [demo]), [chain.live, demo]))[0];
  const base = chain.market ?? demo;
  const m = chain.live || !apiPriced ? base : { ...base, priceA: apiPriced.priceA };
  const [mine, setMine] = useState<Trade[]>([]);
  const onPlaced = useCallback((t: Trade) => setMine((x) => [t, ...x]), []);
  // ?side=a|b (from the home hero "Back X" buttons) preselects the bet slip side.
  const [initialSide, setInitialSide] = useState<Side | undefined>(undefined);
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('side');
    if (v === 'a' || v === 'b') {
      setInitialSide(v);
      // Came from a "Back X" button: bring the bet slip into view if it starts below the fold (phones).
      // Not on a shared call page (/battles/<id>/call): its "a friend shared their call" banner must stay in view.
      if (window.location.pathname.endsWith('/call')) return;
      requestAnimationFrame(() => {
        const slip = document.querySelector('.hx-o-slip');
        if (slip && slip.getBoundingClientRect().top > window.innerHeight * 0.6) slip.scrollIntoView({ block: 'start', behavior: 'smooth' });
      });
    }
  }, []);

  return (
    <div className="hx-page">
      <div className="hx-page__bar">
        <Link href="/" className="hx-back"><IconArrowLeft size={16} /> All battles</Link>
        {m.real && <ShareBattle m={m} />}
      </div>
      <Scoreboard m={m} now={now} />

      <div className="hx-arena-grid">
        <div className="hx-arena-grid__main">
          {m.kind !== 'go_live' && <div className="hx-o-chart"><RaceChart m={m} /></div>}
          <div className="hx-o-feed"><HypeFeed m={m} now={now} extra={mine} /></div>
        </div>
        <aside className="hx-arena-grid__side" aria-label="Your pick and settlement">
          <div className="hx-o-slip"><BetSlip m={m} onPlaced={onPlaced} initialSide={initialSide} chain={chain} /></div>
          {m.creator && <div className="hx-o-creator"><CreatorNote m={m} /></div>}
          <div className="hx-o-model"><ModelOdds m={m} /></div>
          <div className="hx-o-hype"><HypeMeter m={m} /></div>
          <div className="hx-o-trust"><TrustPanel m={m} now={now} /></div>
        </aside>
      </div>
      {m.real && (
        <p className="hx-report">
          Something wrong with this battle, or you’re the streamer and want it removed?{' '}
          <a className="hw-link" href={mailto(`Report: ${m.title} (${m.id})`, `Battle: ${battleUrl(m.id)}\n\nWhat’s wrong:\n`)}>Report this battle</a>
        </p>
      )}
      {about}
    </div>
  );
}
