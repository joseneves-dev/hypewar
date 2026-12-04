'use client';
/* Hypewar — My bets: a betting-slip wallet. Claimable winnings spotlight, stats, colour-coded ticket cards with live P/L. */
import '../../styles/hypewar-screens.css';
import { useCallback, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { POSITIONS, marketById } from '../../hypewar/mock';
import { pct, priceOf, usd } from '../../hypewar/format';
import { useNow } from '../../hypewar/useNow';
import { IconCoins, IconSwords, IconTrophy, IconWallet } from '../../hypewar/icons';
import type { Market, Position } from '../../hypewar/types';
import { TugOfWar } from '../../components/hypewar/Scoreboard';
import {
  Burst, GlowAvatar, HwToast, IconArrowRight, IconGift, IconSparkles, IconTarget, IconTrendDown, IconTrendUp, LivePill,
  clockCells, outcomeLabel, sideColor, useCountUp,
} from '../../components/hypewar/ArenaKit';

interface Row { p: Position; m: Market; settled: boolean; won: boolean; value: number; pnl: number; payout: number }
type Filter = 'all' | 'live' | 'won' | 'lost';

export function Portfolio() {
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('all');
  const [claimed, setClaimed] = useState(false);
  const [toast, setToast] = useState(false);
  const closeToast = useCallback(() => setToast(false), []);

  const rows: Row[] = POSITIONS.map((p) => {
    const m = marketById(p.marketId)!;
    const settled = m.status === 'settled';
    const won = settled && m.winner === p.side;
    const value = settled ? (won ? p.shares : 0) : p.shares * priceOf(m, p.side);
    return { p, m, settled, won, value, pnl: value - p.cost, payout: p.shares };
  });
  const open = rows.filter((r) => !r.settled);
  const claimable = claimed ? 0 : rows.filter((r) => r.won).reduce((s, r) => s + r.value, 0);
  const wonTotal = rows.filter((r) => r.won).reduce((s, r) => s + r.value, 0);
  const openValue = open.reduce((s, r) => s + r.value, 0);
  const maxPayout = open.reduce((s, r) => s + r.payout, 0);
  const pnl = rows.reduce((s, r) => s + r.pnl, 0);
  const settledRows = rows.filter((r) => r.settled);
  const winRate = settledRows.length ? settledRows.filter((r) => r.won).length / settledRows.length : 0;
  const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'live' ? !r.settled : filter === 'won' ? r.won : r.settled && !r.won));
  const big = useCountUp(claimed ? wonTotal : claimable, 1300, 0);

  const counts: Record<Filter, number> = { all: rows.length, live: open.length, won: rows.filter((r) => r.won).length, lost: settledRows.filter((r) => !r.won).length };

  return (
    <div className="hx-page">
      <header className="hx-pagehead">
        <span className="hx-pagehead__eyebrow"><IconWallet size={14} /> Your bets wallet</span>
        <h1 className="hx-pagehead__title">My bets</h1>
        <p className="hx-pagehead__sub">Live tickets are valued at the current pm-AMM price. Every winning share pays 1 mUSDC.</p>
      </header>

      <div className="hx-wallet-top">
        <section className={`hx-claim${claimed ? ' is-claimed' : ''}`} role="region" aria-label="Claimable winnings">
          <span className="hx-claim__glow" aria-hidden="true" />
          {claimed && <Burst colors={['#fbbf24', '#fff', '#f472b6', '#34d399', '#a78bfa']} count={36} seed={11} />}
          <span className="hx-claim__trophy" aria-hidden="true"><IconTrophy size={40} /></span>
          <span className="hx-claim__label">{claimed ? 'Winnings claimed' : claimable > 0 ? 'Winnings ready to claim' : 'Nothing to claim yet'}</span>
          <span className="hx-claim__value ax-num">{usd(big)}</span>
          <span className="hx-claim__foot">
            {claimed ? <>Sent to your wallet. Run it back?</> : claimable > 0 ? <>You called it on {rows.filter((r) => r.won).map((r) => outcomeLabel(r.m, r.p.side)).join(', ')}. Collect your bag.</> : <>Your live tickets could pay up to <b className="ax-num">{usd(maxPayout)}</b>.</>}
          </span>
          {claimed ? (
            <Link href="/" className="hx-claim__btn"><IconSwords size={18} /> Find the next battle</Link>
          ) : (
            <button type="button" className="hx-claim__btn" disabled={claimable <= 0} onClick={() => { setClaimed(true); setToast(true); }}>
              <IconGift size={18} /> Claim {usd(claimable)}
            </button>
          )}
        </section>

        <section className="ax-card hx-wstats" role="region" aria-label="Summary">
          <div className="ax-statgroup ax-statgroup--stack">
            <div className="ax-statgroup__cell">
              <span className="ax-statgroup__icon"><IconWallet size={18} /></span>
              <span className="ax-statgroup__text"><span className="ax-statgroup__label">In play now</span><span className="ax-statgroup__value ax-num">{usd(openValue)}</span></span>
            </div>
            <div className="ax-statgroup__cell">
              <span className="ax-statgroup__icon ax-statgroup__icon--c2"><IconTarget size={18} /></span>
              <span className="ax-statgroup__text"><span className="ax-statgroup__label">Max payout if all hit</span><span className="ax-statgroup__value ax-num">{usd(maxPayout)}</span></span>
            </div>
            <div className="ax-statgroup__cell">
              <span className="ax-statgroup__icon ax-statgroup__icon--c3"><IconCoins size={18} /></span>
              <span className="ax-statgroup__text">
                <span className="ax-statgroup__label">Profit / loss</span>
                <span className="ax-statgroup__value ax-num" style={{ color: pnl >= 0 ? 'var(--ax-success-500)' : 'var(--ax-danger-500)' }}>{pnl >= 0 ? '+' : ''}{usd(pnl)}</span>
              </span>
            </div>
            <div className="ax-statgroup__cell">
              <span className="ax-statgroup__icon ax-statgroup__icon--c4"><IconSparkles size={18} /></span>
              <span className="ax-statgroup__text"><span className="ax-statgroup__label">Hit rate</span><span className="ax-statgroup__value ax-num">{settledRows.length ? pct(winRate) : '—'}</span></span>
            </div>
          </div>
        </section>
      </div>

      <div className="hx-section-head">
        <h2 className="hx-section-head__title">Your tickets</h2>
        <div className="ax-tabs ax-tabs--pill">
          <div className="ax-tabs__list" role="tablist" aria-label="Filter tickets">
            {(['all', 'live', 'won', 'lost'] as Filter[]).map((f) => (
              <button key={f} type="button" role="tab" aria-selected={filter === f} className={`ax-tabs__tab${filter === f ? ' is-active' : ''}`} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All' : f === 'live' ? 'Live' : f === 'won' ? 'Won' : 'Lost'}
                <span className="ax-tabs__badge ax-badge ax-badge--soft ax-badge--neutral ax-badge--pill">{counts[f]}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="hx-tickets">
        {shown.map((r) => <TicketCard key={r.p.marketId + r.p.side} r={r} now={now} claimed={claimed} />)}
        {shown.length === 0 && (
          <div className="hx-empty ax-card" style={{ margin: 0 }}>
            <IconSwords size={28} />
            <b>No tickets here</b>
            <span>Pick a side in a live battle and it shows up right here.</span>
            <Link href="/" className="ax-btn ax-btn--primary ax-btn--sm" style={{ marginTop: 8 }}>Browse battles</Link>
          </div>
        )}
      </div>

      {toast && <HwToast title={`${usd(wonTotal)} claimed`} message="Winnings are in your wallet. Devnet mUSDC — bragging rights are real though." onClose={closeToast} icon={<IconTrophy size={18} />} />}
    </div>
  );
}

function TicketCard({ r, now, claimed }: { r: Row; now: number | null; claimed: boolean }) {
  const { p, m, settled, won, value, pnl, payout } = r;
  const c = m.b ? (p.side === 'a' ? m.a : m.b) : m.a;
  const col = sideColor(m, p.side);
  const lost = settled && !won;
  const state = won ? 'won' : lost ? 'lost' : 'live';
  const cells = clockCells(m.endTs, now);
  const up = pnl >= 0;

  return (
    <article className={`hx-tix is-${state}`} style={{ '--c': col } as CSSProperties} aria-label={`${m.title}: your pick ${outcomeLabel(m, p.side)}, ${state}`}>
      {won && <span className="ax-ribbon ax-ribbon--corner ax-ribbon--top-end ax-ribbon--success">Winner</span>}
      <div className="hx-tix__band">
        <GlowAvatar c={c} size={56} live={state === 'live'} dim={lost} crown={won} />
        <span className="hx-tix__who">
          <span className="hx-tix__eyebrow">Your pick</span>
          <b className="hx-tix__pick">{outcomeLabel(m, p.side)}</b>
          <Link href={`/battles/${m.id}`} className="hx-tix__title">{m.title} <IconArrowRight size={13} /></Link>
        </span>
        <span className="hx-tix__status">
          {state === 'live' ? <LivePill /> : won ? <span className="ax-badge ax-badge--solid ax-badge--success ax-badge--pill">{claimed ? 'Paid out' : 'Won'}</span> : <span className="ax-badge ax-badge--soft ax-badge--neutral ax-badge--pill">Lost</span>}
          {state === 'live' && <span className="hx-tix__clock ax-num">{cells.map((x) => x.v).join(':')}</span>}
        </span>
      </div>

      {state === 'live' && <div className="hx-tix__odds"><TugOfWar m={m} compactMode /></div>}

      <div className="hx-tix__tear" aria-hidden="true" />

      <dl className="hx-tix__nums">
        <div><dt>Staked</dt><dd className="ax-num">{usd(p.cost)}</dd></div>
        <div><dt>{state === 'live' ? 'Worth now' : 'Returned'}</dt><dd className="ax-num">{usd(value)}</dd></div>
        <div>
          <dt>P/L</dt>
          <dd className={`ax-num hx-pl ${up ? 'is-up' : 'is-down'}`}>{up ? <IconTrendUp size={14} /> : <IconTrendDown size={14} />}{up ? '+' : ''}{usd(pnl)}</dd>
        </div>
      </dl>

      <div className="hx-tix__foot">
        {state === 'live' ? (
          <><span>Pays <b className="ax-num">{usd(payout)}</b> if {outcomeLabel(m, p.side)} takes it</span><span className="ax-num hx-tix__price">at {pct(priceOf(m, p.side))}</span></>
        ) : won ? (
          <><IconTrophy size={16} /><span>Called it. <b className="ax-num">{p.shares.toFixed(1)}</b> shares paid <b className="ax-num">{usd(payout)}</b>.</span></>
        ) : (
          <span>{outcomeLabel(m, m.winner === 'a' ? 'a' : 'b')} took this one. Next battle is yours.</span>
        )}
      </div>
    </article>
  );
}

export default Portfolio;
