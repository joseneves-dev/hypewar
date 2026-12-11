'use client';
/*
 * Hypewar bet slip — pick a side (big buttons in each creator's colour), pick
 * an amount, see "Win $X" in large type, confirm. Demo flow: a short "signing"
 * state, then a ticket stub with a burst and a toast. Respects reduced motion.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import type { Market, Side, Trade } from '../../hypewar/types';
import { SWAP_FEE, bettingClosesAt, cleanStake, estShares, isBettingOpen, multiplier, pct, priceOf, musdc, shortWhen } from '../../hypewar/format';
import { useNow } from '../../hypewar/useNow';
import { IconBolt, IconCheck, IconInfo, IconTrophy, IconWallet } from '../../hypewar/icons';
import { xShareUrl } from '../../hypewar/share';
import { callFromTicket, callUrl, pickShareText } from '../../hypewar/callShare';
import { requestTestFunds } from '../../hypewar/faucet';
import { X_HANDLE, X_URL } from '../../hypewar/contact';
import { guestFundingState, isGuest, usePlayNow } from '../../hypewar/usePlayNow';
import { inAppBrowser } from '../../hypewar/guestWallet';
import { Burst, GlowAvatar, HwToast, IconLock, IconTrendDown, IconTrendUp, outcomeLabel, sideColor } from './ArenaKit';
import { PublicKey } from '@solana/web3.js';
import { useAnchorWallet, useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { explorerTx } from '../../hypewar/config';
import type { MarketAccount } from '../../hypewar/chain';
import { useLazyPmAmm } from '../../hypewar/useLazyPmAmm';
import { refreshBalances, useMusdcBalance } from './WalletBar';
import { addCost, refreshPositions } from '../../hypewar/stakes';
import { SOL_SHORT, betErrorMessage } from '../../hypewar/betErrors';
import { FUNDING_FAILED, NOT_ENOUGH, decidePending, pendingMatches, slippageCheck, stepStates, type PendingPick, type PendingStep } from '../../hypewar/pendingPick';
import { isChunkLoadError, SDK_LOAD_FAILED } from '../../hypewar/betErrors';

// Battles are backed with ~100 test mUSDC: a 25 bet moves 50/50 to about 57%, a 100 bet would swing it to ~75%.
const QUICK = [5, 10, 25, 50];

type Chain = { address?: string; account?: MarketAccount | null; refresh?: () => Promise<MarketAccount | null> | void };

/** Below this the faucet sends a SOL top-up (api faucetRules SOL_TOPUP_BELOW): offer the button before a pick fails. */
const SOL_LOW = 0.008 * 1e9;

export function BetSlip({ m, onPlaced, initialSide, chain }: { m: Market; onPlaced?: (t: Trade) => void; initialSide?: Side; chain?: Chain }) {
  const [side, setSide] = useState<Side>(initialSide ?? (m.priceA >= 0.5 ? 'a' : 'b'));
  // Start on the favourite: the first render has the 50/50 placeholder, so take the favourite again once the real
  // (chain) price is in — then stop. A later price move (someone else's bet) must never switch the fan's pick, and
  // neither may anything after the fan picks a side or touches the stake.
  const picked = useRef(Boolean(initialSide));
  useEffect(() => { if (initialSide) { picked.current = true; setSide(initialSide); } }, [initialSide]);
  useEffect(() => {
    if (picked.current) return;
    setSide(m.priceA >= 0.5 ? 'a' : 'b');
    if (chain?.account) picked.current = true;
  }, [m.priceA, chain?.account]);
  const [amount, setAmount] = useState('5');
  const [phase, setPhase] = useState<'idle' | 'signing' | 'done'>('idle');
  const [toast, setToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<{ side: Side; usdc: number; win: number; id: string; sig?: string } | null>(null);

  const { connected, publicKey, wallet } = useWallet();
  const { connection } = useConnection();
  const [funding, setFunding] = useState(false);
  const { setVisible } = useWalletModal();
  const playNow = usePlayNow();
  const guest = isGuest(wallet?.adapter.name);
  // One-tap first pick: the pick a visitor made with no wallet yet, placed by itself once the guest wallet is set up and
  // funded (decidePending). Dropped when the fan changes side or stake, or leaves the slip (it lives in this component).
  const [pending, setPending] = useState<PendingPick | null>(null);
  const [pendingStep, setPendingStep] = useState<PendingStep>('wallet');
  const [guestFunding, setGuestFunding] = useState<string | null>(null);
  useEffect(() => {
    setGuestFunding(guestFundingState()); // funding started before this slip was on screen
    const on = (e: Event) => { const d = (e as CustomEvent<string>).detail; setGuestFunding(d); if (d === 'done') { setError(null); setSolCheck((n) => n + 1); } if (d === 'error') setError(FUNDING_FAILED); };
    window.addEventListener('hw:guest-funding', on);
    return () => window.removeEventListener('hw:guest-funding', on);
  }, []);
  const anchorWallet = useAnchorWallet();
  const balance = useMusdcBalance();
  const real = Boolean(chain?.address); // a real devnet market backs this battle
  // The pm-AMM SDK (quotes, signing) is its own chunk: fetched once the slip is up, only for real markets.
  const pm = useLazyPmAmm(real);
  // SOL for fees: read once per wallet (and after each pick / top-up), so a wallet that ran dry sees the button first.
  const [solLow, setSolLow] = useState(false);
  const [solCheck, setSolCheck] = useState(0);
  useEffect(() => {
    if (!real || !connected || !publicKey) { setSolLow(false); return; }
    let live = true;
    connection.getBalance(publicKey).then((l) => { if (live) setSolLow(l < SOL_LOW); }, () => {});
    return () => { live = false; };
  }, [real, connected, publicKey, connection, solCheck]);

  const usdc = Math.max(0, Math.min(10_000, Number(amount) || 0));
  const price = priceOf(m, side);
  const quote = useMemo(() => (pm.lib && real && chain?.account && usdc > 0 ? pm.lib.quoteBuy(chain.account, side, usdc) : null), [pm.lib, real, chain?.account, side, usdc]);
  const shares = useMemo(() => (quote && quote.sharesRaw > 0 ? quote.sharesRaw / 1e6 : estShares(usdc, price)), [quote, usdc, price]);
  const profit = shares - usdc;
  const fee = usdc * SWAP_FEE;
  const now = useNow(5_000);
  const finalStretch = m.status === 'live' && now !== null && !isBettingOpen(m, now);
  const open = m.status === 'live' && !finalStretch;
  const col = sideColor(m, side);
  const closeToast = useCallback(() => setToast(false), []);
  const short = real && connected && balance !== null && usdc > balance;

  // The shares on screen (raw): the on-chain quote, or the estimate at the listed price before the first chain read.
  const shownRaw = quote && quote.sharesRaw > 0 ? quote.sharesRaw : Math.floor(shares * 1e6);

  const finish = (sig?: string, won = shares, pick: Pick<PendingPick, 'side' | 'usdc'> = { side, usdc }) => {
    const { side, usdc } = pick;
    const id = sig ? `${sig.slice(0, 4)}…${sig.slice(-4)}` : `HW-${Math.floor(Date.now() / 1000).toString(36).toUpperCase().slice(-5)}`;
    setTicket({ side, usdc, win: won, id, sig });
    setPhase('done');
    setToast(true);
    onPlaced?.({ id, wallet: 'You', side, usdc, price: won > 0 ? Math.min(0.99, (usdc * (1 - SWAP_FEE)) / won) : price, t: Date.now() });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!open || usdc <= 0 || phase !== 'idle' || pending) return;
    setError(null);
    if (!real) {
      // Demo battle (no devnet market): simulated ticket.
      setPhase('signing');
      setTimeout(() => finish(), 1100);
      return;
    }
    // No wallet yet: one tap does it all — guest wallet (test key), test funds, then this pick (the effect below).
    // Phantom/Solflare via the link under the button. A tap while the guest wallet is still being funded waits too.
    if (!connected || (guest && guestFunding === 'start')) {
      // The fan chose this side by tapping: from here a price arriving (chain read) must not move it to the favourite.
      picked.current = true;
      setPending({ side, usdc, at: Date.now(), shownRaw });
      setPendingStep(connected ? 'funds' : 'wallet');
      if (!connected) playNow();
      return;
    }
    if (!anchorWallet) return setVisible(true);
    if (short) return setError(NOT_ENOUGH);
    await place({ side, usdc, shownRaw });
  };

  /** Sign and send a pick: the one on the slip (the button), or a pending one-tap pick — its side, stake and the shares
   *  shown when the fan tapped, never whatever the slip shows by the time the wallet is ready. */
  const place = async (pick: Pick<PendingPick, 'side' | 'usdc' | 'shownRaw'> = { side, usdc, shownRaw }) => {
    if (!anchorWallet) return;
    const { side, usdc } = pick;
    setError(null);
    setPhase('signing');
    const done = (sig: string, got: number) => {
      if (publicKey) addCost(publicKey.toBase58(), chain!.address!, side, usdc); // stake for My bets P/L
      finish(sig, got, pick);
      chain?.refresh?.();
      refreshBalances();
      refreshPositions();
      setSolCheck((n) => n + 1);
    };
    let expected = (pick.shownRaw ?? 0) / 1e6;
    try {
      const lib = pm.lib ?? (await pm.load());
      const market = new PublicKey(chain!.address!);
      // Re-read reserves right before signing.
      const fresh = (await chain?.refresh?.()) ?? null;
      const q = fresh ? lib.quoteBuy(fresh, side, usdc) : null;
      if (!q || !(q.minOut > 0)) {
        setError('Couldn’t get a price quote from Solana — try again in a moment.');
        setPhase('idle');
        return;
      }
      // The user agreed to the shares on screen when they tapped: if the price has moved more than 3% against them
      // since, show the new quote (the slip re-renders from the fresh reserves) and ask for a second tap.
      const shownRaw = pick.shownRaw ?? 0;
      const slip = slippageCheck(shownRaw, q);
      if (slip.kind === 'moved') {
        setError(`Price moved: you’d now get ${(q.sharesRaw / 1e6).toFixed(2)} shares (was ${(shownRaw / 1e6).toFixed(2)}). Check the new payout and confirm again.`);
        setPhase('idle');
        return;
      }
      const minOut = slip.minOut;
      expected = q.sharesRaw / 1e6;
      const sig = await lib.signingClient(connection, anchorWallet).send.swap(market, side === 'a' ? 'usdcToYes' : 'usdcToNo', Math.round(usdc * 1e6), minOut);
      done(sig, expected);
    } catch (err) {
      const msg = (err as Error).message || String(err);
      // Confirmation timed out? The bet may still have landed — check before calling it a failure (no double bets).
      const sig = /not confirmed|expired|block ?height|timed? ?out/i.test(msg) ? msg.match(/[1-9A-HJ-NP-Za-km-z]{80,90}/)?.[0] : undefined;
      if (sig) {
        const st = await connection.getSignatureStatus(sig, { searchTransactionHistory: true }).catch(() => null);
        if (st?.value && !st.value.err) return done(sig, expected);
        setError(st?.value?.err ? betErrorMessage(JSON.stringify(st.value.err), guest) : 'Not confirmed yet — check “My picks” in a minute before trying again.');
      } else setError(isChunkLoadError(err) ? SDK_LOAD_FAILED : betErrorMessage(msg, guest));
      if (SOL_SHORT.test(msg)) setSolLow(true);
      setPhase('idle');
    }
  };

  // Drive a pending one-tap pick: wait for the wallet and the test funds, then place it (or drop it, saying why).
  const placeRef = useRef(place);
  placeRef.current = place;
  const [pendingTick, setPendingTick] = useState(0);
  const [autoPlacing, setAutoPlacing] = useState(false); // a pending pick is being signed and sent
  useEffect(() => {
    if (!pending) return;
    let fundedBefore = false;
    try { fundedBefore = Boolean(publicKey && localStorage.getItem(`hypewar:guest-funded:${publicKey.toBase58()}`)); } catch { /* storage unavailable */ }
    const d = decidePending(pending, { open, connected, guest, signer: Boolean(anchorWallet), funding: guestFunding, balance, fundedBefore, now: Date.now() });
    if (d.kind === 'wait') {
      setPendingStep(d.step);
      // Re-check now and then: the timeout, and a localStorage flag that changes without a render.
      const t = setTimeout(() => setPendingTick((n) => n + 1), 2_000);
      return () => clearTimeout(t);
    }
    setPending(null);
    if (d.kind === 'cancel') { if (d.reason) setError(d.reason); return; }
    // The slip should still show the tapped pick (changing it drops the pending one): if it somehow doesn't, ask again.
    if (!pendingMatches(pending, side, usdc)) { setError('Your pick changed while your wallet was set up — check it and tap again.'); return; }
    setAutoPlacing(true);
    void placeRef.current(pending).finally(() => setAutoPlacing(false));
  }, [pending, pendingTick, open, connected, guest, anchorWallet, guestFunding, balance, publicKey]);
  /** The fan changed the pick (side or stake): the remembered one-tap pick no longer stands. */
  const cancelPending = () => setPending(null);
  const auto = pending !== null || autoPlacing;

  const getFunds = async () => {
    if (!publicKey) return;
    setFunding(true);
    setError(null);
    try {
      const { ok, body: j } = await requestTestFunds(publicKey.toBase58());
      if (!ok) setError(j.error ?? 'Couldn’t get test money — try again later.');
      else if (!j.musdc && !j.sol && j.notes?.length) setError(j.notes.join('. '));
      // SOL arrived but no mUSDC (the test-money source is down): say so, or the button looks like it did nothing.
      else if (!j.musdc && j.notes?.some((n) => /mUSDC/.test(n))) setError(j.notes.filter((n) => /mUSDC/.test(n)).join('. '));
      setTimeout(() => { refreshBalances(); setSolCheck((n) => n + 1); }, 1500);
    } catch {
      setError('Couldn’t reach Hypewar for test money — try again in a moment.');
    } finally {
      setFunding(false);
    }
  };

  // Settled, result in (dispute window) or under review: no odds to bet on any more — say what happened and what's next.
  if (m.status === 'settled' || m.status === 'review' || (m.status === 'disputing' && m.winner)) {
    const w = m.status === 'review' ? undefined : m.winner;
    const paid = m.status === 'settled' || !m.payoutAt || (now !== null && now >= m.payoutAt);
    return (
      <section className="ax-card hx-slip is-final" role="region" aria-label="Result" style={{ '--sc': w ? sideColor(m, w) : 'var(--ax-accent)' } as CSSProperties}>
        <div className="hx-slip__final">
          <span className="hx-slip__trophy"><IconTrophy size={34} /></span>
          <span className="hx-slip__eyebrow">{m.status === 'settled' ? 'Final result' : w ? 'Result in' : 'Under review'}</span>
          <b className="hx-slip__winname">{w ? outcomeLabel(m, w) : 'Being checked'}</b>
          <span className="hx-slip__note">{!w ? 'A tie, missing Twitch data or a late reading: we check the readings and post the result. Picks are closed.'
            : m.status === 'settled' ? 'took the win. Winning tickets paid 1 mUSDC per share.'
            : paid ? 'takes it. Winning tickets pay 1 mUSDC per share — claim them in My picks.'
            : `takes it. Picks are closed; winning tickets pay 1 mUSDC per share from ${shortWhen(m.payoutAt!, now ?? Date.now())}.`}</span>
          <Link className="ax-btn ax-btn--primary ax-btn--block" href="/portfolio"><IconWallet className="ax-btn__icon" /><span className="ax-btn__label">Check my picks</span></Link>
        </div>
      </section>
    );
  }

  return (
    <section className="ax-card hx-slip" role="region" aria-label="Your pick" style={{ '--sc': col } as CSSProperties}>
      <div className="hx-slip__head">
        <span>
          <span className="hx-slip__eyebrow">Your pick</span>
          <h2 className="hx-slip__title">{phase === 'done' ? 'You’re in!' : 'Who you got?'}</h2>
        </span>
        <span className="hx-chip-mono" title={real ? `Real pm-AMM market ${chain?.address}` : 'Demo battle — simulated ticket'}>{real ? 'pm-AMM · devnet · live' : 'demo · display only'}</span>
      </div>

      {phase === 'done' && ticket ? (
        <div className="hx-ticket" style={{ '--sc': sideColor(m, ticket.side) } as CSSProperties}>
          <Burst colors={[sideColor(m, ticket.side), 'var(--ax-warning-500)', 'var(--ax-viz-pink)', 'var(--ax-viz-cyan)']} />
          <span className="hx-ticket__check"><IconCheck size={30} /></span>
          <span className="hx-ticket__lead">Ticket locked</span>
          <b className="hx-ticket__pick">{musdc(ticket.usdc, ticket.usdc % 1 ? 2 : 0)} on {outcomeLabel(m, ticket.side)}</b>
          <div className="hx-ticket__tear" aria-hidden="true" />
          <div className="hx-ticket__rows">
            <span>Ticket</span><b className="ax-num">{ticket.id}</b>
            <span>Pays if it hits</span><b className="ax-num hx-win-text">{musdc(ticket.win)}</b>
          </div>
          {ticket.sig && (
            <a href={explorerTx(ticket.sig)} target="_blank" rel="noreferrer" style={{ fontSize: 'var(--ax-text-xs)' }}>View transaction on Solana Explorer ↗</a>
          )}
          <div className="hx-ticket__actions">
            <a className="ax-btn ax-btn--primary ax-btn--sm" href={xShareUrl(pickShareText(outcomeLabel(m, ticket.side), callFromTicket(ticket.side, ticket.usdc, ticket.win)), callUrl(m.id, callFromTicket(ticket.side, ticket.usdc, ticket.win)))} target="_blank" rel="noreferrer">Share my pick</a>
            <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm" onClick={() => { setPhase('idle'); setTicket(null); }}>Pick again</button>
            <Link className="ax-btn ax-btn--ghost ax-btn--sm" href="/portfolio">View my picks</Link>
          </div>
          <p className="hx-slip__disclaimer" style={{ textAlign: 'center', margin: 0 }}>Results get posted on X — <a className="hw-link" href={X_URL} target="_blank" rel="noreferrer">follow @{X_HANDLE}</a></p>
          {guest && inAppBrowser() && (
            <p className="hx-slip__disclaimer" style={{ textAlign: 'center', margin: 0 }}>Opened from X or another app? Open hypewar.fun in Safari or Chrome to keep this ticket — this browser may forget your test wallet.</p>
          )}
        </div>
      ) : (
        <form className="hx-slip__form" onSubmit={submit}>
          <div className="hx-pick" role="radiogroup" aria-label="Pick a side" onKeyDown={(e) => {
            // Radio keys: arrows move the pick (and focus) between the two sides; Tab leaves the group.
            const to: Side | null = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? 'a' : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 'b' : null;
            if (!to || !open) return;
            e.preventDefault();
            picked.current = true;
            if (to !== side) cancelPending();
            setSide(to);
            e.currentTarget.querySelector<HTMLButtonElement>(`[data-side="${to}"]`)?.focus();
          }}>
            {(['a', 'b'] as Side[]).map((s) => {
              const p = priceOf(m, s);
              const on = side === s;
              const c = m.b ? (s === 'a' ? m.a : m.b) : null;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  data-side={s}
                  disabled={!open}
                  className={`hx-pick__btn${on ? ' is-on' : ''}`}
                  style={{ '--pc': sideColor(m, s) } as CSSProperties}
                  onClick={() => { picked.current = true; if (s !== side) cancelPending(); setSide(s); }}
                >
                  {c ? <GlowAvatar c={c} size={40} /> : <span className="hx-pick__glyph" aria-hidden="true">{s === 'a' ? <IconTrendUp size={22} /> : <IconTrendDown size={22} />}</span>}
                  <span className="hx-pick__name">{outcomeLabel(m, s, true)}</span>
                  {!m.picksClosed && <span className="hx-pick__odds ax-num">{multiplier(p).toFixed(2)}x</span>}
                  <span className="hx-pick__pct ax-num">{pct(p)} chance</span>
                  {on && <span className="hx-pick__tick" aria-hidden="true"><IconCheck size={14} /></span>}
                </button>
              );
            })}
          </div>

          <div className="hx-amount">
            <label className="hx-amount__label" htmlFor="hx-amount">Stake</label>
            <div className="hx-amount__field">
              <input id="hx-amount" inputMode="decimal" autoComplete="off" value={amount} disabled={!open} onChange={(e) => { picked.current = true; cancelPending(); setAmount(cleanStake(e.target.value)); }} aria-describedby="hx-amount-help" />
              <span className="hx-amount__unit">mUSDC</span>
            </div>
            <div className="hx-quick" role="group" aria-label="Quick amounts">
              {QUICK.map((v) => (
                <button key={v} type="button" disabled={!open} className={`hx-quick__btn${usdc === v ? ' is-on' : ''}`} onClick={() => { picked.current = true; if (String(v) !== amount) cancelPending(); setAmount(String(v)); }} aria-label={`${v} mUSDC`}>{v}</button>
              ))}
            </div>
          </div>

          {!m.picksClosed && <>
          <div className="hx-win">
            <span className="hx-win__cap">Win</span>
            <b className="hx-win__val ax-num">{musdc(shares)}</b>
            <span className="hx-win__sub">
              {usdc <= 0 ? 'Enter a stake to see your payout'
                : profit >= 0 ? <>+{musdc(profit)} profit if <b>{outcomeLabel(m, side)}</b> takes it · <b className="ax-num">{(shares / usdc).toFixed(2)}x</b> your stake</>
                : <>At these odds a win pays back less than your stake ({(shares / usdc).toFixed(2)}x)</>}
            </span>
          </div>

          <dl className="hx-fine" id="hx-amount-help">
            <dt>Price now</dt><dd className="ax-num">{pct(price)}</dd>
            {usdc > 0 && shares > 0 && (
              <>
                <dt>Your avg price</dt><dd className="ax-num">{pct((usdc * (1 - SWAP_FEE)) / shares)}</dd>
              </>
            )}
            <dt>Fee (2%)</dt><dd className="ax-num">{musdc(fee)}</dd>
            <dt>Shares</dt><dd className="ax-num">{shares.toFixed(2)}</dd>
          </dl>
          </>}
          {!m.picksClosed && usdc > 0 && shares > 0 && (usdc * (1 - SWAP_FEE)) / shares - price > 0.05 && (
            <p className="hx-slip__disclaimer" role="note" style={{ color: 'var(--ax-warning-500)' }}>
              Big pick for this pool: your stake moves the odds from {pct(price)} to about {pct((usdc * (1 - SWAP_FEE)) / shares)} on average. Smaller picks get a better price.
            </p>
          )}

          <button type="submit" className={`hx-cta${phase === 'signing' || pending ? ' is-busy' : ''}`} disabled={!open || usdc <= 0 || phase !== 'idle' || pending !== null} aria-busy={phase === 'signing' || pending !== null}>
            {!open ? (
              <><IconLock size={18} /> {m.picksClosed ? 'Picks closed early' : m.status === 'upcoming' ? 'Opens at kick-off' : finalStretch ? 'Final stretch — picks closed' : 'Picks closed'}</>
            ) : pending ? (
              <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> {pendingStep === 'wallet' ? 'Setting up your wallet…' : 'Getting test tokens…'}</>
            ) : phase === 'signing' ? (
              <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> {guest ? 'Placing your pick on Solana…' : 'Confirm in your wallet…'}</>
            ) : real && !connected ? (
              <><IconBolt size={18} /> Play now</>
            ) : (
              <><IconBolt size={18} /> Lock it in — {musdc(usdc, usdc % 1 ? 2 : 0)} on {outcomeLabel(m, side, true)}</>
            )}
          </button>
          {auto && (
            <div className="hx-steps" role="status" aria-live="polite">
              <ol className="hx-steps__list" aria-label={`${musdc(pending?.usdc ?? usdc, (pending?.usdc ?? usdc) % 1 ? 2 : 0)} on ${outcomeLabel(m, pending?.side ?? side, true)}`}>
                {stepStates(autoPlacing ? 'placing' : pendingStep).map((st) => (
                  <li key={st.id} className={`hx-steps__item is-${st.state}`} aria-current={st.state === 'current' ? 'step' : undefined}>
                    <span className="hx-steps__mark" aria-hidden="true">{st.state === 'done' ? <IconCheck size={12} /> : st.state === 'current' ? <span className="ax-spinner ax-spinner--sm" /> : null}</span>
                    {st.label}{st.state === 'current' ? '…' : ''}
                  </li>
                ))}
              </ol>
              {pending && <button type="button" className="hw-link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit', fontSize: 'var(--ax-text-xs)' }} onClick={cancelPending}>Cancel</button>}
            </div>
          )}
          {open && real && !connected && !pending && (
            <p className="hx-slip__disclaimer" style={{ textAlign: 'center' }}>No wallet app needed. Have Phantom or Solflare?{' '}
              <button type="button" className="hw-link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', font: 'inherit' }} onClick={() => setVisible(true)}>Connect it (Devnet)</button></p>
          )}
          {guestFunding === 'start' && !auto && <p role="status" className="hx-slip__disclaimer">Getting your test funds…</p>}
          {open && real && pm.failed && !error && <p role="status" className="hx-slip__disclaimer">Couldn’t load the Solana tools for this page — retrying. Check your connection; payouts shown are estimates until it loads.</p>}
          {error && <p role="alert" className="hx-slip__disclaimer" style={{ color: 'var(--ax-danger-500)' }}>{error}</p>}
          {open && real && connected && balance !== null && (balance < 1 || short || solLow) && guestFunding !== 'start' && !auto && (
            <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm ax-btn--block" onClick={getFunds} disabled={funding}>
              <IconWallet className="ax-btn__icon" />
              <span className="ax-btn__label">{funding ? 'Sending test funds…'
                : balance < 1 || short ? `Get test funds — you have ${musdc(balance)}`
                : 'Get SOL for fees (free test SOL)'}</span>
            </button>
          )}
          {m.picksClosed && <p className="hx-slip__disclaimer" role="note"><span>Picks closed early: the result already looked decided (Hypewar's estimate gave <b>{outcomeLabel(m, m.picksClosed.p >= 0.5 ? 'a' : 'b')}</b> {pct(Math.max(m.picksClosed.p, 1 - m.picksClosed.p))} on {new Date(m.picksClosed.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}), so nobody can pick a near-certain winner at stale odds. The battle still runs and settles from the Twitch readings as normal.</span></p>}
          {m.status === 'live' && !m.picksClosed && now !== null && <p className="hx-slip__disclaimer">Picks close at <b>{new Date(bettingClosesAt(m)).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</b> — the last 10% of the battle is locked.</p>}
          {/* The guest wallet is always on devnet: the network hint is for wallet apps (Phantom, Solflare) only. */}
          <p className="hx-slip__disclaimer"><IconInfo size={14} /> Each winning share pays 1 mUSDC. Odds move as people pick. Devnet test tokens only{connected && !guest ? <> — <b>set your wallet to Solana Devnet</b></> : null}.</p>
        </form>
      )}

      {toast && ticket && (
        <HwToast
          title={`You picked ${outcomeLabel(m, ticket.side)}`}
          message={<>Stake {musdc(ticket.usdc, ticket.usdc % 1 ? 2 : 0)} · pays <b>{musdc(ticket.win)}</b> if it hits. Good luck!</>}
          onClose={closeToast}
        />
      )}
    </section>
  );
}
