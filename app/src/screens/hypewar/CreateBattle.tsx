'use client';
/* Hypewar — Start a battle. Anyone can open one by backing its pool with their own test mUSDC: pick the format and the
 * channels, take Hypewar's suggested opening odds or set your own, choose how much to put in, sign once. Hypewar settles
 * it from Twitch data like every other battle; after settlement the creator collects what the pool returns (My picks). */
import '../../styles/hypewar-screens.css';
import { useCallback, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { Transaction } from '@solana/web3.js';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { useWalletModal } from '@solana/wallet-adapter-react-ui';
import { BattleCard } from '../../components/hypewar/BattleCard';
import { Scoreboard } from '../../components/hypewar/Scoreboard';
import { refreshBalances, useMusdcBalance } from '../../components/hypewar/WalletBar';
import { useNow } from '../../hypewar/useNow';
import { usePlayNow } from '../../hypewar/usePlayNow';
import { musdc } from '../../hypewar/format';
import { IconBolt, IconClock, IconCoins, IconInfo, IconSwords, IconUsers } from '../../hypewar/icons';
import type { Creator, Market, MarketKind } from '../../hypewar/types';
import {
  CREATE_LIMITS, clampPct, confirmBattle, fetchQuote, openBattle,
  type CreateInput, type CreateKind, type CreateMetric, type Quote,
} from '../../hypewar/createBattle';
import { Burst, HwToast, IconArrowLeft, IconArrowRight, IconEye, IconRocket, IconTarget, IconUserPlus, Stepper } from '../../components/hypewar/ArenaKit';

const KINDS: { k: CreateKind; label: string; blurb: string; icon: ReactNode }[] = [
  { k: 'battle', label: 'Head-to-head', blurb: 'Streamer vs streamer', icon: <IconSwords size={22} /> },
  { k: 'over_under', label: 'Over / under', blurb: 'A streamer vs a number', icon: <IconTarget size={22} /> },
  { k: 'go_live', label: 'Goes live', blurb: 'Will they stream in time?', icon: <IconBolt size={22} /> },
];
const METRICS: { id: Exclude<CreateMetric, 'goes_live'>; label: string; unit: string; blurb: string; icon: ReactNode }[] = [
  { id: 'peak_viewers', label: 'Peak live viewers', unit: 'viewers', blurb: 'Biggest crowd at any moment', icon: <IconEye size={20} /> },
  { id: 'follower_gain', label: 'Followers gained', unit: 'followers', blurb: 'Who grows the most', icon: <IconUserPlus size={20} /> },
];
const DURATIONS = [
  { m: 60, label: '1h', sub: 'Tonight' },
  { m: 180, label: '3h', sub: 'A stream' },
  { m: 24 * 60, label: '24h', sub: 'Day' },
  { m: 3 * 24 * 60, label: '3d', sub: 'Weekend' },
  { m: 7 * 24 * 60, label: '7d', sub: 'Week' },
];
const POOLS = [25, 50, 100, 250, 500];

const STEPS = [
  { label: 'The format', hint: 'Type & metric', icon: <IconSwords size={18} /> },
  { label: 'The matchup', hint: 'Who & how long', icon: <IconUsers size={18} /> },
  { label: 'Odds & pool', hint: 'Back it & launch', icon: <IconRocket size={18} /> },
];
const LOGIN = /^[a-z0-9_]{3,25}$/;
const clean = (s: string) => s.trim().replace(/^@/, '').toLowerCase();

/** Base64 → bytes without Node's Buffer (not in the browser bundle). */
const fromB64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

type Phase = 'edit' | 'quoting' | 'signing' | 'confirming' | 'done';

export function CreateBattle() {
  const now = useNow(1000);
  const { connection } = useConnection();
  const { publicKey, signTransaction, connected } = useWallet();
  const { setVisible } = useWalletModal();
  const playNow = usePlayNow();
  const balance = useMusdcBalance();

  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [kind, setKind] = useState<CreateKind>('battle');
  const [metric, setMetric] = useState<Exclude<CreateMetric, 'goes_live'>>('peak_viewers');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [line, setLine] = useState('');
  const [minutes, setMinutes] = useState(180);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [pct, setPct] = useState(50);
  const [pool, setPool] = useState(50);
  const [phase, setPhase] = useState<Phase>('edit');
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; title: string; sig: string; pending: boolean } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const input: CreateInput = { kind, metric: kind === 'go_live' ? 'goes_live' : metric, a, b, line, minutes };
  const unit = kind === 'go_live' ? '' : METRICS.find((x) => x.id === metric)!.unit;
  const okA = LOGIN.test(clean(a));
  const okB = kind !== 'battle' || (LOGIN.test(clean(b)) && clean(b) !== clean(a));
  const okLine = kind !== 'over_under' || (/^\d+$/.test(line) && Number(line) >= 1 && Number(line) <= 10_000_000);
  const durLabel = DURATIONS.find((d) => d.m === minutes)?.label ?? `${Math.round(minutes / 60)}h`;
  const suggested = quote ? clampPct(quote.suggestedBps / 100) : null;
  const sideLabel = (s: 'a' | 'b') => {
    if (kind === 'battle') return s === 'a' ? quote?.sideA.displayName ?? (clean(a) || 'Side A') : quote?.sideB?.displayName ?? (clean(b) || 'Side B');
    if (kind === 'over_under') return s === 'a' ? 'Over' : 'Under';
    return s === 'a' ? 'Goes live' : 'Stays offline';
  };
  const poolOk = Number.isFinite(pool) && pool >= CREATE_LIMITS.minLiquidity && pool <= CREATE_LIMITS.maxLiquidity;
  const enough = balance === null || balance >= pool;
  const busy = phase === 'quoting' || phase === 'signing' || phase === 'confirming';

  // Any change to the matchup makes the quote stale: ask again on the way to the odds.
  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); setQuote(null); setError(null); };

  const go = (i: number) => { setStep(i); setMaxReached((x) => Math.max(x, i)); setError(null); };
  const toOdds = async () => {
    if (quote) return go(2);
    setPhase('quoting');
    setError(null);
    try {
      const q = await fetchQuote(input);
      setQuote(q);
      setPct(clampPct(q.suggestedBps / 100));
      go(2);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPhase('edit');
    }
  };

  const launch = async () => {
    if (!publicKey || !signTransaction) return setVisible(true);
    setError(null);
    setPhase('signing');
    let opened: Awaited<ReturnType<typeof openBattle>> | null = null;
    let sig: string | null = null;
    const landed = (id: string, title: string, s: string, pending: boolean) => {
      setCreated({ id, title, sig: s, pending });
      setPhase('done');
      setToast('Your battle is live');
      refreshBalances();
    };
    try {
      opened = await openBattle(input, publicKey.toBase58(), pct * 100, pool);
      const tx = Transaction.from(fromB64(opened.tx));
      const signed = await signTransaction(tx);
      sig = await connection.sendRawTransaction(signed.serialize(), { skipPreflight: false });
      setPhase('confirming');
      const res = await connection.confirmTransaction({ signature: sig, blockhash: tx.recentBlockhash!, lastValidBlockHeight: opened.lastValidBlockHeight }, 'confirmed');
      if (res.value.err) throw new Error(`transaction failed: ${JSON.stringify(res.value.err)}`);
      const c = await confirmBattle(opened.id).catch(() => ({ status: 'draft' }));
      landed(opened.id, opened.title, sig, c.status !== 'open');
    } catch (e) {
      const msg = (e as Error).message || String(e);
      // Sent but the confirmation failed or timed out: it may still have landed. Ask the chain (and the API) before
      // calling it a failure, so nobody opens the same battle twice.
      if (sig && opened && !/transaction failed/.test(msg)) {
        const st = await connection.getSignatureStatus(sig, { searchTransactionHistory: true }).catch(() => null);
        if (st?.value && !st.value.err) {
          const c = await confirmBattle(opened.id).catch(() => ({ status: 'draft' }));
          return landed(opened.id, opened.title, sig, c.status !== 'open');
        }
        if (!st?.value) {
          setError('Not confirmed yet. Check the battle list in a minute before trying again: it may still open.');
          setPhase('edit');
          return;
        }
      }
      console.warn('[hypewar] create failed:', msg);
      setError(/reject|denied|cancel/i.test(msg) ? 'Cancelled in your wallet — nothing was sent.'
        : /insufficient|0x1\b/i.test(msg) ? 'Not enough mUSDC or SOL in your wallet — get test funds and try again.'
        : /block ?height|expired/i.test(msg) ? 'That took too long and the transaction expired — nothing was taken. Try again.'
        : opened ? `The battle wasn’t created: ${msg.slice(0, 160)}` : msg);
      setPhase('edit');
    }
  };
  const reset = () => { setPhase('edit'); setStep(0); setMaxReached(0); setQuote(null); setCreated(null); setError(null); };

  const preview: Market = useMemo(() => {
    const start = now ?? 0;
    const mk = (s: Quote['sideA'] | null | undefined, login: string, color: string): Creator =>
      ({ handle: s?.login ?? (login || 'streamer'), displayName: s?.displayName ?? (login || 'Streamer'), platform: 'twitch', verified: false, followers: 0, color, image: s?.image });
    const A = mk(quote?.sideA, clean(a), 'var(--ax-viz-violet)');
    const B = mk(quote?.sideB, clean(b), 'var(--ax-viz-cyan)');
    const n = Number(line) || 0;
    const mLabel = kind === 'go_live' ? 'Goes live' : METRICS.find((x) => x.id === metric)!.label;
    const mk2: MarketKind = kind === 'battle' ? 'live_battle' : kind === 'over_under' ? 'over_under' : 'go_live';
    return {
      id: 'preview', kind: mk2, platform: 'twitch', metric: mLabel, metricUnit: unit,
      title: quote?.title ?? (kind === 'battle' ? `${A.displayName} vs ${B.displayName}` : kind === 'go_live' ? `${A.displayName} goes live` : `${A.displayName} over ${n.toLocaleString('en-US')}`),
      question: kind === 'battle' ? `Who gets more ${mLabel.toLowerCase()} in the next ${durLabel}?`
        : kind === 'go_live' ? `Will ${A.displayName} go live in the next ${durLabel}?`
        : `Will ${A.displayName} get more than ${n.toLocaleString('en-US')} ${unit}?`,
      a: A, b: kind === 'battle' ? B : undefined, threshold: kind === 'over_under' ? n : undefined,
      startTs: start, endTs: start + minutes * 60_000, status: 'live', priceA: pct / 100,
      volume: 0, traders: 0, picksKnown: true, liquidity: pool, series: [], trades: [], affiliated: false, real: true,
      creator: { wallet: publicKey?.toBase58() ?? 'you', pool, openingP: pct / 100, suggestedP: suggested === null ? null : suggested / 100 },
    };
  }, [a, b, kind, metric, line, minutes, pool, pct, quote, now, unit, durLabel, publicKey, suggested]);

  const canNext = step === 0 ? true : okA && okB && okLine;

  return (
    <div className="hx-page">
      <header className="hx-pagehead">
        <span className="hx-pagehead__eyebrow"><IconBolt size={14} /> Open to everyone · test tokens, no real money</span>
        <h1 className="hx-pagehead__title">Start a battle</h1>
        <p className="hx-pagehead__sub">Pick a matchup, set the opening odds and back the pool with your own test mUSDC. Hypewar settles it from official Twitch data.</p>
      </header>

      <div className="hx-create">
        <div className="hx-create__form">
          {phase === 'done' && created ? (
            <section className="ax-card hx-launched" role="region" aria-label="Battle launched">
              <Burst colors={['var(--ax-viz-violet)', 'var(--ax-viz-cyan)', 'var(--ax-warning-500)', 'var(--ax-viz-pink)']} count={34} seed={3} />
              <span className="hx-launched__icon"><IconRocket size={34} /></span>
              <span className="hx-launched__eyebrow">It’s on</span>
              <h2 className="hx-launched__title">{created.title}</h2>
              <p className="hx-launched__sub">
                Your {musdc(pool, 0)} is in the pool and picks are open.{created.pending ? ' It can take a minute to show up in the list.' : ''} When it settles, collect what the pool returns from My picks.
              </p>
              <div className="ax-cluster" style={{ gap: 'var(--ax-space-2)', justifyContent: 'center' }}>
                <button type="button" className="ax-btn ax-btn--secondary" onClick={reset}>Start another</button>
                <Link href={`/battles/tw-${created.id}`} className="ax-btn ax-btn--primary"><span className="ax-btn__label">Go to your battle</span></Link>
              </div>
            </section>
          ) : (
            <section className="ax-card hx-builder" role="region" aria-label="Battle builder">
              <div className="hx-builder__stepper">
                <Stepper steps={STEPS} current={step} maxReached={maxReached} onGo={(i) => (i < 2 || quote) && !busy && go(i)} />
              </div>
              <form className="hx-builder__body" onSubmit={(e) => {
                e.preventDefault();
                if (busy) return;
                if (step === 0) go(1);
                else if (step === 1) { if (canNext) void toOdds(); }
                else void launch();
              }}>
                {step === 0 && (
                  <>
                    <fieldset className="hx-fs">
                      <legend>What kind of battle?</legend>
                      <div className="hx-bigchips hx-bigchips--3">
                        {KINDS.map((x) => (
                          <label key={x.k} className={`hx-bigchip${kind === x.k ? ' is-on' : ''}`}>
                            <input type="radio" name="kind" value={x.k} checked={kind === x.k} onChange={() => touch(setKind)(x.k)} className="ax-visually-hidden" />
                            <span className="hx-bigchip__icon">{x.icon}</span>
                            <b>{x.label}</b>
                            <small>{x.blurb}</small>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    {kind !== 'go_live' && (
                      <fieldset className="hx-fs">
                        <legend>What are we measuring on Twitch?</legend>
                        <div className="hx-bigchips">
                          {METRICS.map((x) => (
                            <label key={x.id} className={`hx-bigchip hx-bigchip--row${metric === x.id ? ' is-on' : ''}`}>
                              <input type="radio" name="metric" value={x.id} checked={metric === x.id} onChange={() => touch(setMetric)(x.id)} className="ax-visually-hidden" />
                              <span className="hx-bigchip__icon">{x.icon}</span>
                              <span><b>{x.label}</b><small>{x.blurb}</small></span>
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    )}
                  </>
                )}

                {step === 1 && (
                  <>
                    <div className={`hx-matchup${kind === 'battle' ? '' : ' is-solo'}`}>
                      <div className="ax-field">
                        <label className="ax-label" htmlFor="cb-a">{kind === 'battle' ? 'Streamer A' : 'Streamer'}</label>
                        <div className="ax-input-group">
                          <span className="ax-input-group__addon">@</span>
                          <input id="cb-a" className={`ax-input${a && !okA ? ' is-invalid' : ''}`} value={a} onChange={(e) => touch(setA)(e.target.value)} placeholder="twitch login" autoComplete="off" aria-invalid={Boolean(a) && !okA} />
                        </div>
                      </div>
                      {kind === 'battle' && <span className="hx-matchup__vs" aria-hidden="true">VS</span>}
                      {kind === 'battle' && (
                        <div className="ax-field">
                          <label className="ax-label" htmlFor="cb-b">Streamer B</label>
                          <div className="ax-input-group">
                            <span className="ax-input-group__addon">@</span>
                            <input id="cb-b" className={`ax-input${b && !okB ? ' is-invalid' : ''}`} value={b} onChange={(e) => touch(setB)(e.target.value)} placeholder="twitch login" autoComplete="off" aria-invalid={Boolean(b) && !okB} aria-describedby="cb-b-msg" />
                          </div>
                          {b && !okB && <span id="cb-b-msg" className="ax-field__message ax-error">Pick a different channel (3–25 letters, numbers or _).</span>}
                        </div>
                      )}
                      {kind === 'over_under' && (
                        <div className="ax-field">
                          <label className="ax-label" htmlFor="cb-th">The line ({metric === 'peak_viewers' ? 'peak viewers' : 'followers gained'})</label>
                          <input id="cb-th" className="ax-input ax-num" inputMode="numeric" value={line} placeholder="e.g. 20000" onChange={(e) => touch(setLine)(e.target.value.replace(/\D/g, '').slice(0, 8))} aria-invalid={Boolean(line) && !okLine} />
                        </div>
                      )}
                    </div>
                    <span className="hx-fs__hint">Channels need at least 10,000 followers{kind === 'go_live' ? ' and must be offline now' : ''}.</span>
                    <fieldset className="hx-fs">
                      <legend>How long does it run?</legend>
                      <div className="hx-chips hx-chips--grid">
                        {DURATIONS.map((d) => (
                          <label key={d.m} className={`hx-chip hx-chip--stack${minutes === d.m ? ' is-on' : ''}`}>
                            <input type="radio" name="dur" value={d.m} checked={minutes === d.m} onChange={() => touch(setMinutes)(d.m)} className="ax-visually-hidden" />
                            <b className="ax-num">{d.label}</b><small>{d.sub}</small>
                          </label>
                        ))}
                      </div>
                      <span className="hx-fs__hint">Picks close at 90% of the time; the result is read at the end.</span>
                    </fieldset>
                  </>
                )}

                {step === 2 && quote && (
                  <>
                    <fieldset className="hx-fs">
                      <legend>Opening odds</legend>
                      <div className="hx-odds">
                        <div className="hx-odds__sides ax-num">
                          <span><b>{sideLabel('a')}</b> {pct}%</span>
                          <span><b>{sideLabel('b')}</b> {100 - pct}%</span>
                        </div>
                        <input
                          type="range" className="hx-odds__range" min={CREATE_LIMITS.minPct} max={CREATE_LIMITS.maxPct} step={1} value={pct}
                          onChange={(e) => setPct(clampPct(Number(e.target.value)))} aria-label={`Chance of ${sideLabel('a')}, in percent`}
                          aria-valuetext={`${sideLabel('a')} ${pct}%, ${sideLabel('b')} ${100 - pct}%`}
                        />
                        <div className="hx-odds__hint">
                          <span>Hypewar’s fair odds: <b className="ax-num">{suggested}% / {100 - suggested!}%</b></span>
                          {pct !== suggested && <button type="button" className="ax-btn ax-btn--ghost ax-btn--sm" onClick={() => setPct(suggested!)}>Use fair odds</button>}
                        </div>
                      </div>
                      <span className="hx-fs__hint">
                        {suggested !== null && Math.abs(pct - suggested) >= 15
                          ? 'These odds are far from the fair estimate: traders can buy the cheap side, and that comes out of your pool.'
                          : 'Hypewar’s estimate from the live numbers right now. You can move it; traders move the price after that.'}
                      </span>
                    </fieldset>
                    <fieldset className="hx-fs">
                      <legend>Back the pool (your test mUSDC)</legend>
                      <div className="hx-chips hx-chips--grid hx-chips--5">
                        {POOLS.map((s) => (
                          <label key={s} className={`hx-chip hx-chip--stack${pool === s ? ' is-on' : ''}`}>
                            <input type="radio" name="pool" value={s} checked={pool === s} onChange={() => setPool(s)} className="ax-visually-hidden" />
                            <b className="ax-num">{s}</b><small>mUSDC · {s >= 250 ? 'Deep' : s >= 100 ? 'Solid' : 'Starter'}</small>
                          </label>
                        ))}
                      </div>
                      <span className="hx-fs__hint">
                        More in the pool means steadier prices for traders. After settlement you collect what the pool returns: it can be more or less than you put in.
                        {connected && balance !== null && <> You have <b className="ax-num">{musdc(balance, 0)}</b>.</>}
                      </span>
                    </fieldset>
                    <dl className="hx-review">
                      <div><dt><IconSwords size={14} /> Battle</dt><dd>{quote.title}</dd></div>
                      <div><dt><IconTarget size={14} /> Opens at</dt><dd className="ax-num">{sideLabel('a')} {pct}% · {sideLabel('b')} {100 - pct}%</dd></div>
                      <div><dt><IconClock size={14} /> Runs</dt><dd>{durLabel}, starting when you launch</dd></div>
                      <div><dt><IconCoins size={14} /> Your pool</dt><dd className="ax-num">{musdc(pool, 0)}</dd></div>
                    </dl>
                    <p className="hx-note"><IconInfo size={16} /> Hypewar settles every battle from official Twitch data, with the readings posted on Solana. You sign one transaction that opens the market and puts your mUSDC in its pool. The 1% fee share for a market’s owner goes to Hypewar, which settles it.</p>
                    {kind !== 'battle' && (
                      <p className="hx-note"><IconInfo size={16} /> If the result becomes certain before picks close ({kind === 'go_live' ? 'the streamer goes live' : 'the line is crossed'}), traders can still buy the winning side from your pool. Pull your pool from My picks as soon as that happens.</p>
                    )}
                    {connected && !enough && (
                      <div className="ax-alert ax-alert--warning" role="status" style={{ margin: 0 }}>Your wallet has {musdc(balance ?? 0, 0)} — pick a smaller pool or get test funds from the wallet menu.</div>
                    )}
                  </>
                )}

                {error && <div className="ax-alert ax-alert--danger" role="alert" style={{ margin: 0 }}>{error}</div>}

                <div className="hx-builder__nav">
                  {step > 0 ? (
                    <button type="button" className="ax-btn ax-btn--ghost" onClick={() => go(step - 1)} disabled={busy}><IconArrowLeft size={16} /> Back</button>
                  ) : <span />}
                  {step < 2 ? (
                    <button type="submit" className="ax-btn ax-btn--primary ax-btn--lg" disabled={!canNext || busy} aria-busy={phase === 'quoting'}>
                      {phase === 'quoting' ? <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> Checking on Twitch…</> : <>Next: {STEPS[step + 1].label} <IconArrowRight size={16} /></>}
                    </button>
                  ) : !connected ? (
                    <span className="ax-cluster" style={{ gap: 'var(--ax-space-2)' }}>
                      <button type="button" className="ax-btn ax-btn--secondary" onClick={() => setVisible(true)}>Connect wallet</button>
                      <button type="button" className="ax-btn ax-btn--primary" onClick={playNow}>Play with test money</button>
                    </span>
                  ) : (
                    <button type="submit" className="hx-cta hx-cta--auto" style={{ '--sc': 'var(--ax-accent)' } as CSSProperties} disabled={busy || !poolOk || !enough} aria-busy={busy}>
                      {phase === 'signing' ? <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> Sign in your wallet…</>
                        : phase === 'confirming' ? <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> Opening on Solana…</>
                        : <><IconRocket size={18} /> Launch with {musdc(pool, 0)}</>}
                    </button>
                  )}
                </div>
              </form>
            </section>
          )}
        </div>

        <aside className="hx-create__preview" aria-label="Live preview">
          <span className="hx-preview-cap"><span className="hx-preview-cap__dot" aria-hidden="true" /> Preview — what traders will see</span>
          <Scoreboard m={preview} now={now} headingLevel={2} />
          <span className="hx-preview-cap">In the battle feed</span>
          <div className="hx-preview-card" inert><BattleCard m={preview} now={now} link={false} /></div>
        </aside>
      </div>

      {toast && <HwToast title={toast} onClose={closeToast} icon={<IconRocket size={18} />} />}
    </div>
  );
}
