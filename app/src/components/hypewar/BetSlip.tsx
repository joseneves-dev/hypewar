'use client';
/*
 * Hypewar bet slip — pick a side (big buttons in each creator's colour), pick
 * an amount, see "Win $X" in large type, confirm. Demo flow: a short "signing"
 * state, then a ticket stub with a burst and a toast. Respects reduced motion.
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import type { Market, Side, Trade } from '../../hypewar/types';
import { SWAP_FEE, bettingClosesAt, estShares, isBettingOpen, multiplier, pct, priceOf, usd } from '../../hypewar/format';
import { useNow } from '../../hypewar/useNow';
import { IconBolt, IconCheck, IconInfo, IconTrophy, IconWallet } from '../../hypewar/icons';
import { Burst, GlowAvatar, HwToast, IconLock, IconTrendDown, IconTrendUp, outcomeLabel, sideColor } from './ArenaKit';
import { PublicKey } from '@solana/web3.js';
import { useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { explorerTx, type MarketAccount } from '../../hypewar/chain';
import { quoteBuy, usePmAmm } from '../../hypewar/usePmAmm';
import { refreshBalances, useMusdcBalance } from './WalletBar';
import { addCost, refreshPositions } from '../../hypewar/usePositions';

const QUICK = [5, 10, 25, 50, 100];
const MAX_STAKE = 10_000;

/** Stake input: digits and one dot, at most 2 decimals, capped at MAX_STAKE. */
function cleanStake(raw: string): string {
  let v = raw.replace(/[^0-9.]/g, '');
  const dot = v.indexOf('.');
  if (dot !== -1) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  if (Number(v) > MAX_STAKE) v = String(MAX_STAKE);
  return v;
}

type Chain = { address?: string; account?: MarketAccount | null; refresh?: () => Promise<MarketAccount | null> | void };

export function BetSlip({ m, onPlaced, initialSide, chain }: { m: Market; onPlaced?: (t: Trade) => void; initialSide?: Side; chain?: Chain }) {
  const [side, setSide] = useState<Side>(initialSide ?? (m.priceA >= 0.5 ? 'a' : 'b'));
  useEffect(() => { if (initialSide) setSide(initialSide); }, [initialSide]);
  const [amount, setAmount] = useState('25');
  const [phase, setPhase] = useState<'idle' | 'signing' | 'done'>('idle');
  const [toast, setToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<{ side: Side; usdc: number; win: number; id: string; sig?: string } | null>(null);

  const { connected, publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const pmamm = usePmAmm();
  const balance = useMusdcBalance();
  const real = Boolean(chain?.address); // a real devnet market backs this battle

  const usdc = Math.max(0, Math.min(10_000, Number(amount) || 0));
  const price = priceOf(m, side);
  const quote = useMemo(() => (real && chain?.account && usdc > 0 ? quoteBuy(chain.account, side, usdc) : null), [real, chain?.account, side, usdc]);
  const shares = useMemo(() => (quote && quote.sharesRaw > 0 ? quote.sharesRaw / 1e6 : estShares(usdc, price)), [quote, usdc, price]);
  const profit = shares - usdc;
  const fee = usdc * SWAP_FEE;
  const now = useNow(5_000);
  const finalStretch = m.status === 'live' && now !== null && !isBettingOpen(m, now);
  const demo = !m.real; // fictional battles are display-only
  const open = m.status === 'live' && !finalStretch && !demo;
  const col = sideColor(m, side);
  const closeToast = useCallback(() => setToast(false), []);
  const short = real && connected && balance !== null && usdc > balance;

  const finish = (sig?: string) => {
    const id = sig ? `${sig.slice(0, 4)}…${sig.slice(-4)}` : `HW-${Math.floor(Date.now() / 1000).toString(36).toUpperCase().slice(-5)}`;
    setTicket({ side, usdc, win: shares, id, sig });
    setPhase('done');
    setToast(true);
    onPlaced?.({ id, wallet: publicKey ? `${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)}` : 'You', side, usdc, price, t: Date.now() });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!open || usdc <= 0 || phase !== 'idle') return;
    setError(null);
    if (!real) {
      // Demo battle (no devnet market): simulated ticket.
      setPhase('signing');
      setTimeout(() => finish(), 1100);
      return;
    }
    if (!connected || !pmamm) return setVisible(true);
    if (short) return setError('Not enough mUSDC — use “Get test funds” in the wallet menu.');
    setPhase('signing');
    try {
      const market = new PublicKey(chain!.address!);
      // Re-read reserves right before quoting so minOut reflects the current price.
      const fresh = (await chain?.refresh?.()) ?? null;
      const q = fresh ? quoteBuy(fresh, side, usdc) : null;
      if (!q || !(q.minOut > 0)) {
        setError('Couldn’t get a price quote from Solana — try again in a moment.');
        setPhase('idle');
        return;
      }
      const minOut = q.minOut;
      const sig = await pmamm.send.swap(market, side === 'a' ? 'usdcToYes' : 'usdcToNo', Math.floor(usdc * 1e6), minOut);
      if (publicKey) addCost(publicKey.toBase58(), chain!.address!, side, usdc); // stake for My bets P/L
      finish(sig);
      chain?.refresh?.();
      refreshBalances();
      refreshPositions();
    } catch (err) {
      const msg = (err as Error).message || String(err);
      setError(/reject|denied|cancel/i.test(msg) ? 'Transaction cancelled in your wallet.' : /6005|6007|InsufficientOutput|Slippage|stale/i.test(msg) ? 'Price moved — try again.' : /6002|MarketExpired/i.test(msg) ? 'Betting has closed for this battle.' : /insufficient (funds|lamports)|0x1\b/i.test(msg) ? 'Not enough SOL or mUSDC — get test funds from the wallet menu.' : /simulat|revert|unknown error|unexpected error|AccountNotFound|could not find|blockhash/i.test(msg) ? 'Your wallet is probably on Solana Mainnet. Switch it to Solana Devnet (Phantom / Solflare: Settings → Developer / Testnet mode) and try again. MetaMask has no Solana Devnet yet — use Phantom or Solflare.' : `Transaction failed: ${msg.slice(0, 140)}`);
      setPhase('idle');
    }
  };

  if (m.status === 'settled') {
    const w = m.winner;
    return (
      <section className="ax-card hx-slip is-final" role="region" aria-label="Result" style={{ '--sc': w ? sideColor(m, w) : 'var(--ax-accent)' } as CSSProperties}>
        <div className="hx-slip__final">
          <span className="hx-slip__trophy"><IconTrophy size={34} /></span>
          <span className="hx-slip__eyebrow">Final result</span>
          <b className="hx-slip__winname">{w ? outcomeLabel(m, w) : 'Refunded'}</b>
          <span className="hx-slip__note">{w ? 'took the win. Winning tickets paid 1 mUSDC per share.' : 'Under review — an admin decides ties and missing data.'}</span>
          <Link className="ax-btn ax-btn--primary ax-btn--block" href="/portfolio"><IconWallet className="ax-btn__icon" /><span className="ax-btn__label">Check my bets</span></Link>
        </div>
      </section>
    );
  }

  return (
    <section className="ax-card hx-slip" role="region" aria-label="Bet slip" style={{ '--sc': col } as CSSProperties}>
      <div className="hx-slip__head">
        <span>
          <span className="hx-slip__eyebrow">Bet slip</span>
          <h2 className="hx-slip__title">{phase === 'done' ? 'You’re in!' : 'Who you got?'}</h2>
        </span>
        <span className="hx-chip-mono" title={real ? `Real pm-AMM market ${chain?.address}` : 'Demo battle — simulated ticket'}>{real && !demo ? 'pm-AMM · devnet · live' : 'demo · display only'}</span>
      </div>

      {phase === 'done' && ticket ? (
        <div className="hx-ticket" style={{ '--sc': sideColor(m, ticket.side) } as CSSProperties}>
          <Burst colors={[sideColor(m, ticket.side), 'var(--ax-warning-500)', 'var(--ax-viz-pink)', 'var(--ax-viz-cyan)']} />
          <span className="hx-ticket__check"><IconCheck size={30} /></span>
          <span className="hx-ticket__lead">Ticket locked</span>
          <b className="hx-ticket__pick">{usd(ticket.usdc, 0)} on {outcomeLabel(m, ticket.side)}</b>
          <div className="hx-ticket__tear" aria-hidden="true" />
          <div className="hx-ticket__rows">
            <span>Ticket</span><b className="ax-num">{ticket.id}</b>
            <span>Pays if it hits</span><b className="ax-num hx-win-text">{usd(ticket.win)}</b>
          </div>
          {ticket.sig && (
            <a href={explorerTx(ticket.sig)} target="_blank" rel="noreferrer" style={{ fontSize: 'var(--ax-text-xs)' }}>View transaction on Solana Explorer ↗</a>
          )}
          <div className="hx-ticket__actions">
            <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm" onClick={() => { setPhase('idle'); setTicket(null); }}>Bet again</button>
            <Link className="ax-btn ax-btn--ghost ax-btn--sm" href="/portfolio">View my bets</Link>
          </div>
        </div>
      ) : (
        <form className="hx-slip__form" onSubmit={submit}>
          <div className="hx-pick" role="radiogroup" aria-label="Pick a side">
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
                  disabled={!open}
                  className={`hx-pick__btn${on ? ' is-on' : ''}`}
                  style={{ '--pc': sideColor(m, s) } as CSSProperties}
                  onClick={() => setSide(s)}
                >
                  {c ? <GlowAvatar c={c} size={40} /> : <span className="hx-pick__glyph" aria-hidden="true">{s === 'a' ? <IconTrendUp size={22} /> : <IconTrendDown size={22} />}</span>}
                  <span className="hx-pick__name">{outcomeLabel(m, s, true)}</span>
                  <span className="hx-pick__odds ax-num">{multiplier(p).toFixed(2)}x</span>
                  <span className="hx-pick__pct ax-num">{pct(p)} chance</span>
                  {on && <span className="hx-pick__tick" aria-hidden="true"><IconCheck size={14} /></span>}
                </button>
              );
            })}
          </div>

          <div className="hx-amount">
            <label className="hx-amount__label" htmlFor="hx-amount">Stake</label>
            <div className="hx-amount__field">
              <span aria-hidden="true">$</span>
              <input id="hx-amount" inputMode="decimal" autoComplete="off" value={amount} disabled={!open} onChange={(e) => setAmount(cleanStake(e.target.value))} aria-describedby="hx-amount-help" />
              <span className="hx-amount__unit">mUSDC</span>
            </div>
            <div className="hx-quick" role="group" aria-label="Quick amounts">
              {QUICK.map((v) => (
                <button key={v} type="button" disabled={!open} className={`hx-quick__btn${usdc === v ? ' is-on' : ''}`} onClick={() => setAmount(String(v))}>${v}</button>
              ))}
            </div>
          </div>

          <div className="hx-win">
            <span className="hx-win__cap">Win</span>
            <b className="hx-win__val ax-num">{usd(shares)}</b>
            <span className="hx-win__sub">
              {usdc > 0 ? <>{profit >= 0 ? `+${usd(profit)} profit` : `−${usd(-profit)} loss even if it wins`} if <b>{outcomeLabel(m, side)}</b> takes it · <b className="ax-num">{(shares / usdc).toFixed(2)}x</b> your stake</> : 'Enter a stake to see your payout'}
            </span>
          </div>

          <dl className="hx-fine" id="hx-amount-help">
            <dt>Price now</dt><dd className="ax-num">{pct(price)}</dd>
            {usdc > 0 && shares > 0 && (
              <>
                <dt>Your avg price</dt><dd className="ax-num">{pct((usdc * (1 - SWAP_FEE)) / shares)}</dd>
              </>
            )}
            <dt>Fee (2%)</dt><dd className="ax-num">{usd(fee)}</dd>
            <dt>Shares</dt><dd className="ax-num">{shares.toFixed(2)}</dd>
          </dl>
          {usdc > 0 && shares > 0 && (usdc * (1 - SWAP_FEE)) / shares - price > 0.05 && (
            <p className="hx-slip__disclaimer" role="note" style={{ color: 'var(--ax-warning-500)' }}>
              Big bet for this pool: your stake moves the odds from {pct(price)} to about {pct((usdc * (1 - SWAP_FEE)) / shares)} on average. Smaller bets get a better price.
            </p>
          )}

          <button type="submit" className={`hx-cta${phase === 'signing' ? ' is-busy' : ''}`} disabled={!open || usdc <= 0 || phase !== 'idle'} aria-busy={phase === 'signing'}>
            {!open ? (
              <><IconLock size={18} /> {demo ? 'Demo battle — not tradable' : m.status === 'upcoming' ? 'Opens at kick-off' : finalStretch ? 'Final stretch — betting closed' : 'Betting closed'}</>
            ) : phase === 'signing' ? (
              <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> Confirm in wallet…</>
            ) : real && !connected ? (
              <><IconWallet size={18} /> Connect wallet to bet</>
            ) : (
              <><IconBolt size={18} /> Lock it in — {usd(usdc, usdc % 1 ? 2 : 0)} on {outcomeLabel(m, side, true)}</>
            )}
          </button>
          {error && <p role="alert" className="hx-slip__disclaimer" style={{ color: 'var(--ax-danger-500)' }}>{error}</p>}
          {m.status === 'live' && now !== null && <p className="hx-slip__disclaimer">Betting closes at <b>{new Date(bettingClosesAt(m)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b> — the last 10% of the battle is no-bet time.</p>}
          <p className="hx-slip__disclaimer"><IconInfo size={14} /> Each winning share pays 1 mUSDC. Odds move as people bet. Devnet test tokens only — <b>set your wallet to Solana Devnet</b>.</p>
        </form>
      )}

      {toast && ticket && (
        <HwToast
          title={`Bet placed on ${outcomeLabel(m, ticket.side)}`}
          message={<>Stake {usd(ticket.usdc, 0)} · pays <b>{usd(ticket.win)}</b> if it hits. Good luck!</>}
          onClose={closeToast}
        />
      )}
    </section>
  );
}
