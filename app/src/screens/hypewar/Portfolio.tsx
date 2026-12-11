'use client';
/* Hypewar — My bets: a betting-slip wallet. Claimable winnings spotlight, stats, colour-coded ticket cards with live P/L. */
import '../../styles/hypewar-screens.css';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { PublicKey } from '@solana/web3.js';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { useWallet } from '@solana/wallet-adapter-react';
import { usePositions, refreshPositions, setPaid } from '../../hypewar/usePositions';
import { findMarket } from '../../hypewar/realBattles';
import { usePmAmm } from '../../hypewar/usePmAmm';
import { refreshBalances } from '../../components/hypewar/WalletBar';
import Link from 'next/link';
import { pct, priceOf, musdc } from '../../hypewar/format';
import { useNow } from '../../hypewar/useNow';
import { IconCoins, IconSwords, IconTrophy, IconWallet } from '../../hypewar/icons';
import { xShareUrl } from '../../hypewar/share';
import { callFromTicket, callUrl, winShareText } from '../../hypewar/callShare';
import type { Market, Position } from '../../hypewar/types';
import { TugOfWar } from '../../components/hypewar/Scoreboard';
import { CreatorBattles } from '../../components/hypewar/CreatorBattles';
import {
  Burst, GlowAvatar, HwToast, IconArrowRight, IconGift, IconSparkles, IconTarget, IconTrendDown, IconTrendUp, LivePill,
  clockCells, outcomeLabel, resultText, sideColor, useCountUp,
} from '../../components/hypewar/ArenaKit';

interface Row { p: Position; m: Market; settled: boolean; won: boolean; value: number; pnl: number; payout: number; address?: string; costKnown: boolean; paid?: boolean; amountUnknown?: boolean }
type Filter = 'all' | 'live' | 'won' | 'lost';

export function Portfolio() {
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('all');
  const [claimed, setClaimed] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const [justClaimed, setJustClaimed] = useState(0);
  const closeToast = useCallback(() => setToast(false), []);
  const { positions, loading, connected, error: loadError } = usePositions();
  const pmamm = usePmAmm();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const real = connected; // wallet connected → real devnet positions; otherwise nothing to show
  // Claim state belongs to one wallet: switching or disconnecting starts fresh (and closes the claim toast).
  const walletKey = publicKey?.toBase58() ?? null;
  useEffect(() => { setClaimed(false); setJustClaimed(0); setToast(false); }, [walletKey]);

  const rows: Row[] = real
    ? (positions ?? []).flatMap((cp) => {
        const base = findMarket(cp.marketId);
        if (!base) return [];
        const endTs = base.endTs; // the battle end, not the chain market's (it closes at 90%)
        const m: Market = { ...base, endTs, status: cp.resolved ? 'settled' : base.status === 'review' || (base.status === 'disputing' && base.winner) ? base.status : Date.now() < endTs ? 'live' : 'disputing', priceA: cp.priceSide === null ? base.priceA : cp.side === 'a' ? cp.priceSide : 1 - cp.priceSide, marketPda: cp.address };
        const settled = cp.resolved;
        const won = Boolean(cp.won);
        const value = settled ? (won ? cp.shares : 0) : cp.shares * (cp.priceSide ?? priceOf(m, cp.side));
        const cost = cp.cost ?? 0;
        // Paid out but the amount couldn't be recovered: show "—", never a made-up loss.
        const unknown = Boolean(cp.paidUnknown);
        return [{ p: { marketId: cp.marketId, side: cp.side, shares: cp.shares, cost }, m, settled, won, value, pnl: cp.cost === null || unknown ? 0 : value - cost, payout: cp.shares, address: cp.address, costKnown: cp.cost !== null && !unknown, paid: cp.paid, amountUnknown: unknown }];
      })
      // Live first, then settled to claim, then past (paid-out) tickets; newest first within each.
      .sort((x, y) => Number(Boolean(x.paid)) - Number(Boolean(y.paid)) || Number(x.settled) - Number(y.settled) || y.m.endTs - x.m.endTs)
    : [];

  const claim = async () => {
    setClaimError(null);
    if (!pmamm) return setVisible(true);
    setClaiming(true);
    try {
      const failed: string[] = [];
      const wallet = publicKey?.toBase58() ?? '';
      let total = 0; // only what this claim pays out (not earlier payouts)
      for (const r of rows.filter((x) => x.won && !x.paid && x.address)) {
        try {
          setPaid(wallet, r.address!, r.p.side, r.p.shares); // keeps the ticket in history once the shares burn
          await pmamm.send.claimWinnings(new PublicKey(r.address!));
          total += r.value;
        } catch (err) {
          if (/reject|denied|cancel/i.test(String((err as Error).message))) throw err;
          failed.push(r.m.title);
        }
      }
      setJustClaimed(total);
      if (failed.length) setClaimError(`Couldn't claim: ${failed.join(', ')} — try again.`);
      setClaimed(failed.length === 0);
      setToast(true);
    } catch (e) {
      const msg = (e as Error).message || String(e);
      console.warn('[hypewar] claim failed:', msg);
      setClaimError(/reject|denied|cancel/i.test(msg) ? 'Claim cancelled in your wallet.' : 'The claim didn’t go through — try again in a moment.');
    } finally {
      // Always re-read: a claim cancelled halfway has already paid the markets before it, and the total must drop.
      refreshBalances();
      refreshPositions();
      setClaiming(false);
    }
  };
  const open = rows.filter((r) => !r.settled);
  // Connected but nothing read yet (loading, or the read failed): no "nothing to claim" / "no tickets" until we know.
  const pending = real && !positions;
  // A win that settles after an earlier claim must show up again (not stay hidden behind "claimed").
  const unpaidKey = rows.filter((r) => r.won && !r.paid).map((r) => r.p.marketId + r.p.side).join(",");
  const seenUnpaid = useRef(new Set<string>());
  useEffect(() => {
    const keys = unpaidKey ? unpaidKey.split(",") : [];
    if (real && keys.some((k) => !seenUnpaid.current.has(k)) && seenUnpaid.current.size) setClaimed(false);
    keys.forEach((k) => seenUnpaid.current.add(k));
  }, [unpaidKey, real]);
  const claimable = claimed ? 0 : rows.filter((r) => r.won && !r.paid).reduce((s, r) => s + r.value, 0);
  const wonTotal = rows.filter((r) => r.won).reduce((s, r) => s + r.value, 0);
  const openValue = open.reduce((s, r) => s + r.value, 0);
  const maxPayout = open.reduce((s, r) => s + r.payout, 0);
  const pnl = rows.reduce((s, r) => s + r.pnl, 0);
  const settledRows = rows.filter((r) => r.settled);
  const winRate = settledRows.length ? settledRows.filter((r) => r.won).length / settledRows.length : 0;
  const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'live' ? !r.settled : filter === 'won' ? r.won : r.settled && !r.won));
  const big = useCountUp(claimed ? (real ? justClaimed : wonTotal) : claimable, 1300, 0);

  const counts: Record<Filter, number> = { all: rows.length, live: open.length, won: rows.filter((r) => r.won).length, lost: settledRows.filter((r) => !r.won).length };

  return (
    <div className="hx-page">
      <header className="hx-pagehead">
        <span className="hx-pagehead__eyebrow"><IconWallet size={14} /> Your wallet</span>
        <h1 className="hx-pagehead__title">My picks</h1>
        <p className="hx-pagehead__sub">Live tickets are valued at the current pm-AMM price. Every winning share pays 1 mUSDC.</p>
      </header>

      {!real ? (
        <div className="ax-alert ax-alert--info" role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', margin: 0 }}>
          <span style={{ flex: '1 1 260px' }}><b>Connect your wallet</b> to see your picks on Solana devnet (Phantom or Solflare, set to Devnet).</span>
          <button type="button" className="ax-btn ax-btn--primary ax-btn--sm" onClick={() => setVisible(true)}><IconWallet className="ax-btn__icon" /><span className="ax-btn__label">Connect wallet</span></button>
        </div>
      ) : (loading && !positions) ? (
        <p role="status" style={{ margin: 0, color: 'var(--ax-text-muted)' }}>Reading your positions from Solana…</p>
      ) : loadError ? (
        <p role="alert" style={{ margin: 0, color: 'var(--ax-danger-500)' }}>Couldn’t read your picks from Solana right now (the public devnet is busy) — try again in a minute.</p>
      ) : null}

      {real && walletKey && <CreatorBattles wallet={walletKey} pmamm={pmamm} />}

      <div className="hx-wallet-top">
        <section className={`hx-claim${claimed ? ' is-claimed' : ''}`} role="region" aria-label="Claimable winnings">
          <span className="hx-claim__glow" aria-hidden="true" />
          {claimed && <Burst colors={['#fbbf24', '#fff', '#f472b6', '#34d399', '#a78bfa']} count={36} seed={11} />}
          <span className="hx-claim__trophy" aria-hidden="true"><IconTrophy size={40} /></span>
          <span className="hx-claim__label">{claimed ? 'Winnings claimed' : claimable > 0 ? 'Winnings ready to claim' : pending ? 'Your winnings' : 'Nothing to claim yet'}</span>
          <span className="hx-claim__value ax-num">{musdc(big)}</span>
          <span className="hx-claim__foot">
            {claimed ? <>Sent to your wallet. Run it back?</> : claimable > 0 ? <>You called it on {rows.filter((r) => r.won && !r.paid).map((r) => outcomeLabel(r.m, r.p.side)).join(', ')}. Collect your bag.</> : pending ? <>Waiting for your picks from Solana…</> : open.length ? <>Your live tickets could pay up to <b className="ax-num">{musdc(maxPayout)}</b>.</> : <>No live tickets — pick a side in a live battle.</>}
          </span>
          {claimed ? (
            <Link href="/" className="hx-claim__btn"><IconSwords size={18} /> Find the next battle</Link>
          ) : (
            <button type="button" className="hx-claim__btn" disabled={claimable <= 0 || claiming} onClick={claim}>
              <IconGift size={18} /> {claiming ? 'Confirm in wallet…' : `Claim ${musdc(claimable)}`}
            </button>
          )}
          {claimError && <span role="alert" className="hx-claim__foot" style={{ color: 'var(--ax-danger-500)' }}>{claimError}</span>}
        </section>

        <section className="ax-card hx-wstats" role="region" aria-label="Summary">
          <div className="ax-statgroup ax-statgroup--stack">
            <div className="ax-statgroup__cell">
              <span className="ax-statgroup__icon"><IconWallet size={18} /></span>
              <span className="ax-statgroup__text"><span className="ax-statgroup__label">In play now</span><span className="ax-statgroup__value ax-num">{musdc(openValue)}</span></span>
            </div>
            <div className="ax-statgroup__cell">
              <span className="ax-statgroup__icon ax-statgroup__icon--c2"><IconTarget size={18} /></span>
              <span className="ax-statgroup__text"><span className="ax-statgroup__label">Max payout if all hit</span><span className="ax-statgroup__value ax-num">{musdc(maxPayout)}</span></span>
            </div>
            <div className="ax-statgroup__cell">
              <span className="ax-statgroup__icon ax-statgroup__icon--c3"><IconCoins size={18} /></span>
              <span className="ax-statgroup__text">
                <span className="ax-statgroup__label">Profit / loss</span>
                <span className="ax-statgroup__value ax-num" style={{ color: Math.abs(pnl) < 0.005 ? 'var(--ax-text)' : pnl > 0 ? 'var(--ax-success-500)' : 'var(--ax-danger-500)' }}>{pnl > 0.005 ? '+' : ''}{musdc(pnl)}</span>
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
        {shown.map((r) => <TicketCard key={r.p.marketId + r.p.side} r={r} now={now} claimed={claimed || Boolean(r.paid)} />)}
        {shown.length === 0 && !pending && (
          <div className="hx-empty ax-card" style={{ margin: 0 }}>
            <IconSwords size={28} />
            <b>No tickets here</b>
            <span>Pick a side in a live battle and it shows up right here.</span>
            <Link href="/" className="ax-btn ax-btn--primary ax-btn--sm" style={{ marginTop: 8 }}>Browse battles</Link>
          </div>
        )}
      </div>

      {toast && <HwToast title={`${musdc(justClaimed)} claimed`} message="Winnings are in your wallet. Devnet mUSDC — bragging rights are real though." onClose={closeToast} icon={<IconTrophy size={18} />} />}
    </div>
  );
}

function TicketCard({ r, now, claimed }: { r: Row; now: number | null; claimed: boolean }) {
  const { p, m, settled, won, value, pnl, payout } = r;
  const c = m.b ? (p.side === 'a' ? m.a : m.b) : m.a;
  const col = sideColor(m, p.side);
  const lost = settled && !won;
  // Ended (or decided before the end) but not settled yet (dispute window → on-chain resolve): no LIVE pill, no clock.
  const settling = !settled && ((now !== null && now >= m.endTs) || m.status === 'disputing' || m.status === 'review');
  const decided = settling && m.status === 'disputing' && m.winner ? m.winner : null;
  const state = won ? 'won' : lost ? 'lost' : settling ? 'settling' : 'live';
  const cells = clockCells(m.endTs, now);
  const up = pnl >= 0;

  return (
    <article className={`hx-tix is-${state}${r.paid ? ' is-past' : ''}`} style={{ '--c': col } as CSSProperties} aria-label={`${m.title}: your pick ${outcomeLabel(m, p.side)}, ${state}`}>
      {won && !r.paid && <span className="ax-ribbon ax-ribbon--corner ax-ribbon--top-end ax-ribbon--success">Winner</span>}
      <div className="hx-tix__band">
        <GlowAvatar c={c} size={56} live={state === 'live'} dim={lost} crown={won} />
        <span className="hx-tix__who">
          <span className="hx-tix__eyebrow">Your pick</span>
          <b className="hx-tix__pick">{outcomeLabel(m, p.side)}</b>
          {m.removed ? <span className="hx-tix__title">{m.title}</span> : <Link href={`/battles/${m.id}`} className="hx-tix__title">{m.title} <IconArrowRight size={13} /></Link>}
        </span>
        <span className="hx-tix__status">
          {state === 'live' ? <LivePill /> : state === 'settling' ? <span className="ax-badge ax-badge--soft ax-badge--warning ax-badge--pill">{decided ? 'Decided' : 'Settling'}</span> : won ? <span className="ax-badge ax-badge--solid ax-badge--success ax-badge--pill">{claimed ? 'Paid out' : 'Won'}</span> : <span className="ax-badge ax-badge--soft ax-badge--neutral ax-badge--pill">Lost</span>}
          {state === 'live' && <span className="hx-tix__clock ax-num">{cells.map((x) => x.v).join(':')}</span>}
        </span>
      </div>

      {state === 'live' && <div className="hx-tix__odds"><TugOfWar m={m} compactMode /></div>}

      <div className="hx-tix__tear" aria-hidden="true" />

      <dl className="hx-tix__nums">
        <div><dt>Staked</dt><dd className="ax-num">{r.costKnown ? musdc(p.cost) : '—'}</dd></div>
        <div><dt>{state === 'live' ? 'Worth now' : 'Returned'}</dt><dd className="ax-num">{r.amountUnknown ? '—' : musdc(value)}</dd></div>
        <div>
          <dt>P/L</dt>
          <dd className={`ax-num hx-pl ${up ? 'is-up' : 'is-down'}`}>{r.costKnown ? <>{up ? <IconTrendUp size={14} /> : <IconTrendDown size={14} />}{up ? '+' : ''}{musdc(pnl)}</> : '—'}</dd>
        </div>
      </dl>

      <div className="hx-tix__foot">
        {decided ? (
          <span>Result: <b>{resultText(m, decided)}</b>. {decided === p.side ? <>Pays <b className="ax-num">{musdc(payout)}</b> — you can claim it once the result is final on Solana.</> : 'Next battle is yours.'}</span>
        ) : state === 'settling' ? (
          <span>Battle over — result is being settled from the Twitch evidence. Pays <b className="ax-num">{musdc(payout)}</b> if {outcomeLabel(m, p.side)} took it.</span>
        ) : state === 'live' ? (
          <><span>Pays <b className="ax-num">{musdc(payout)}</b> if {outcomeLabel(m, p.side)} takes it</span><span className="ax-num hx-tix__price">at {pct(priceOf(m, p.side))}</span></>
        ) : won ? (
          <><IconTrophy size={16} /><span>{r.paid ? 'Paid out' : 'Called it'}. {payout > 0 ? <><b className="ax-num">{p.shares.toFixed(1)}</b> shares {r.paid ? 'paid' : 'pay'} <b className="ax-num">{musdc(payout)}</b>.</> : null}</span>{m.real && !m.removed && <a className="hw-link" style={{ marginInlineStart: "auto", fontSize: "var(--ax-text-xs)" }} href={xShareUrl(winShareText(outcomeLabel(m, p.side), callFromTicket(p.side, r.costKnown ? p.cost : 0, payout)), callUrl(m.id, callFromTicket(p.side, r.costKnown ? p.cost : 0, payout)))} target="_blank" rel="noreferrer">Share win</a>}</>
        ) : (
          <span>{outcomeLabel(m, p.side === 'a' ? 'b' : 'a')} took this one. Next battle is yours.</span>
        )}
      </div>
    </article>
  );
}
