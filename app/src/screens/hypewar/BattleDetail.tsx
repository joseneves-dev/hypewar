'use client';
/* Hypewar — battle page as an arena: scoreboard hero, bet slip, race chart, hype meter, trust panel, crowd feed. */
import '../../styles/hypewar-screens.css';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Scoreboard } from '../../components/hypewar/Scoreboard';
import { BetSlip } from '../../components/hypewar/BetSlip';
import { HypeFeed, HypeMeter, RaceChart, TrustPanel } from '../../components/hypewar/ArenaPanels';
import { IconArrowLeft } from '../../components/hypewar/ArenaKit';
import { marketById } from '../../hypewar/mock';
import { useNow } from '../../hypewar/useNow';
import { useChainMarket } from '../../hypewar/useChainMarket';
import { useRealBattle } from '../../hypewar/realBattles';
import { ModelOdds } from '../../components/hypewar/ModelOdds';
import type { Market, Side, Trade } from '../../hypewar/types';

export function BattleDetail({ id }: { id: string }) {
  const isReal = id.startsWith('tw-');
  const real = useRealBattle(isReal ? id : '', isReal ? 15_000 : 3_600_000);
  const m = isReal ? real.market ?? undefined : marketById(id);
  const now = useNow();
  if (isReal && real.loading && !m) return <p style={{ padding: 24, color: 'var(--ax-text-muted)' }}>Loading live battle…</p>;
  if (!m) {
    return (
      <>
        <h1 style={{ margin: 0 }}>Battle not found</h1>
        <p>That battle doesn’t exist. <Link href="/">Back to battles</Link></p>
      </>
    );
  }
  return <Arena m={m} now={now} />;
}

function Arena({ m: demo, now }: { m: Market; now: number | null }) {
  // Real devnet market (if this battle was seeded): live price replaces the demo price.
  // Settled markets don't move: poll the chain rarely.
  const chain = useChainMarket(demo, demo.status === 'settled' ? 3_600_000 : 10_000);
  const m = chain.market ?? demo;
  const [mine, setMine] = useState<Trade[]>([]);
  const onPlaced = useCallback((t: Trade) => setMine((x) => [t, ...x]), []);
  // ?side=a|b (from the home hero "Back X" buttons) preselects the bet slip side.
  const [initialSide, setInitialSide] = useState<Side | undefined>(undefined);
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('side');
    if (v === 'a' || v === 'b') setInitialSide(v);
  }, []);

  return (
    <div className="hx-page">
      <Link href="/" className="hx-back"><IconArrowLeft size={16} /> All battles</Link>
      <Scoreboard m={m} now={now} />

      <div className="hx-arena-grid">
        <div className="hx-arena-grid__main">
          <div className="hx-o-chart"><RaceChart m={m} /></div>
          <div className="hx-o-feed"><HypeFeed m={m} now={now} extra={mine} /></div>
        </div>
        <aside className="hx-arena-grid__side" aria-label="Bet and settlement">
          <div className="hx-o-slip"><BetSlip m={m} onPlaced={onPlaced} initialSide={initialSide} chain={chain} /></div>
          <ModelOdds m={m} now={now} />
          <div className="hx-o-hype"><HypeMeter m={m} /></div>
          <div className="hx-o-trust"><TrustPanel m={m} now={now} /></div>
        </aside>
      </div>
    </div>
  );
}

export default BattleDetail;
