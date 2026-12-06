'use client';
/* Hypewar — Start a battle: creator-facing 3-step builder with a big live arena preview. */
import '../../styles/hypewar-screens.css';
import { useCallback, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { BattleCard } from '../../components/hypewar/BattleCard';
import { Scoreboard } from '../../components/hypewar/Scoreboard';
import { useNow } from '../../hypewar/useNow';
import { musdc } from '../../hypewar/format';
import { IconBolt, IconClock, IconCoins, IconInfo, IconSwords, IconTwitch, IconUsers, IconYouTube } from '../../hypewar/icons';
import type { Creator, Market, MarketKind } from '../../hypewar/types';
import {
  Burst, HwToast, IconArrowLeft, IconArrowRight, IconCopy, IconEye, IconPlayerPlay, IconRocket, IconTarget, IconUserPlus, Stepper,
} from '../../components/hypewar/ArenaKit';

type MetricDef = { id: string; label: string; unit: string; blurb: string; icon: ReactNode };
const METRICS: Record<'twitch' | 'youtube', MetricDef[]> = {
  twitch: [
    { id: 'peak_viewers', label: 'Peak live viewers', unit: 'viewers', blurb: 'Who pulls the biggest crowd', icon: <IconEye size={20} /> },
    { id: 'follower_gain', label: 'Followers gained', unit: 'followers', blurb: 'Who grows the fastest', icon: <IconUserPlus size={20} /> },
  ],
  youtube: [
    { id: 'channel_views', label: 'Channel views gained', unit: 'views', blurb: 'Whose channel pops off', icon: <IconEye size={20} /> },
    { id: 'video_views_48h', label: 'Next video at 48h', unit: 'views', blurb: 'Upload vs upload', icon: <IconPlayerPlay size={20} /> },
  ],
};

const KINDS: { k: MarketKind; label: string; blurb: string; icon: ReactNode }[] = [
  { k: 'live_battle', label: 'Live battle', blurb: 'Stream vs stream, tonight', icon: <IconBolt size={22} /> },
  { k: 'battle', label: 'Battle', blurb: 'Head-to-head over days', icon: <IconSwords size={22} /> },
  { k: 'over_under', label: 'Over / under', blurb: 'You vs a number', icon: <IconTarget size={22} /> },
];

const DURATIONS = [
  { h: 2, label: '2h', sub: 'Live' },
  { h: 24, label: '24h', sub: 'Day' },
  { h: 72, label: '3d', sub: 'Weekend' },
  { h: 168, label: '1w', sub: 'Week' },
];
const SEEDS = [50, 100, 250, 500];

/* fictional verified creators — suggested opponents in the preview */
const ROSTER: Creator[] = [
  { handle: 'novaplays', displayName: 'NovaPlays', platform: 'twitch', verified: true, followers: 412_000, color: 'var(--ax-viz-violet)' },
  { handle: 'kairo_live', displayName: 'Kairo', platform: 'twitch', verified: true, followers: 388_500, color: 'var(--ax-viz-cyan)' },
  { handle: 'rookierush', displayName: 'RookieRush', platform: 'twitch', verified: true, followers: 96_300, color: 'var(--ax-viz-emerald)' },
  { handle: 'junoeats', displayName: 'Juno Eats', platform: 'youtube', verified: true, followers: 640_000, color: 'var(--ax-viz-amber)' },
  { handle: 'zedzoom', displayName: 'ZedZoom', platform: 'twitch', verified: true, followers: 731_000, color: 'var(--ax-viz-cyan)' },
];

const STEPS = [
  { label: 'The format', hint: 'Type & metric', icon: <IconSwords size={18} /> },
  { label: 'The matchup', hint: 'Who & how long', icon: <IconUsers size={18} /> },
  { label: 'Launch', hint: 'Liquidity & go', icon: <IconRocket size={18} /> },
];

export function CreateBattle() {
  const now = useNow(1000);
  const [step, setStep] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [kind, setKind] = useState<MarketKind>('live_battle');
  const [platform, setPlatform] = useState<'twitch' | 'youtube'>('twitch');
  const [metricId, setMetricId] = useState('peak_viewers');
  const [a, setA] = useState('novaplays');
  const [b, setB] = useState('kairo_live');
  const [threshold, setThreshold] = useState('20000');
  const [hours, setHours] = useState(2);
  const [seed, setSeed] = useState(100);
  const [phase, setPhase] = useState<'edit' | 'launching' | 'done'>('edit');
  const [toast, setToast] = useState<string | null>(null);
  const closeToast = useCallback(() => setToast(null), []);

  const isBattle = kind === 'battle' || kind === 'live_battle';
  const metric = METRICS[platform].find((x) => x.id === metricId) ?? METRICS[platform][0];
  const pLabel = platform === 'twitch' ? 'Twitch' : 'YouTube';
  const durLabel = DURATIONS.find((d) => d.h === hours)?.label ?? `${hours}h`;
  const okA = /^[a-z0-9_.]{3,25}$/i.test(a);
  const okB = !isBattle || (/^[a-z0-9_.]{3,25}$/i.test(b) && b.toLowerCase() !== a.toLowerCase());
  const okLine = isBattle || Number(threshold) > 0;
  const canNext = step === 0 ? true : step === 1 ? okA && okB && okLine : true;

  const preview: Market = useMemo(() => {
    const known = (h: string) => ROSTER.find((c) => c.handle === h);
    const mk = (h: string, color: string): Creator => {
      const k = known(h);
      return k && k.platform === platform ? k : { handle: h || 'creator', displayName: h || 'Creator', platform, verified: true, followers: 0, color };
    };
    const start = (now ?? 0) + 10 * 60_000;
    const A = mk(a, 'var(--ax-viz-violet)');
    const B = mk(b, 'var(--ax-viz-cyan)');
    const line = Number(threshold) || 0;
    return {
      id: 'preview', kind, platform, metric: metric.label, metricUnit: metric.unit,
      title: isBattle ? `${A.displayName} vs ${B.displayName}` : `${A.displayName} over ${line.toLocaleString('en-US')}?`,
      question: isBattle
        ? `Who gets more ${metric.label.toLowerCase()} on ${pLabel} in the next ${durLabel}?`
        : `Will ${A.displayName} hit more than ${line.toLocaleString('en-US')} ${metric.unit} on ${pLabel}?`,
      a: A, b: isBattle ? B : undefined, threshold: isBattle ? undefined : line,
      startTs: start, endTs: start + hours * 3_600_000, status: 'upcoming', priceA: 0.5,
      volume: 0, traders: 0, liquidity: seed, series: [], trades: [], affiliated: true,
    };
  }, [a, b, kind, platform, metric, threshold, hours, seed, isBattle, now, pLabel, durLabel]);

  const go = (i: number) => { setStep(i); setMaxReached((x) => Math.max(x, i)); };
  const pickKind = (k: MarketKind) => {
    setKind(k);
    if (k === 'live_battle') { setPlatform('twitch'); setMetricId('peak_viewers'); setHours(2); }
    if (k === 'over_under' && metricId === 'video_views_48h') setMetricId(METRICS[platform][0].id);
  };
  const launch = () => {
    setPhase('launching');
    setTimeout(() => { setPhase('done'); setToast('Preview complete — nothing was sent on-chain'); }, 1300);
  };
  const reset = () => { setPhase('edit'); setStep(0); setMaxReached(0); };

  return (
    <div className="hx-page">
      <header className="hx-pagehead">
        <span className="hx-pagehead__eyebrow"><IconBolt size={14} /> For verified creators</span>
        <h1 className="hx-pagehead__title">Start a battle</h1>
        <p className="hx-pagehead__sub">Call out a rival, give your chat something to root for, and earn half of every trading fee. Opens 10 minutes after launch.</p>
      <div className="ax-alert ax-alert--info" role="note" style={{ margin: 0 }}>
        <b>Preview.</b> Self-serve battle creation for verified creators is coming next. Today, real battles are created by the Hypewar team (pm-AMM market + live Twitch data); this page shows the creator flow without sending anything on-chain.
      </div>

      </header>

      <div className="hx-create">
        <div className="hx-create__form">
          {phase === 'done' ? (
            <section className="ax-card hx-launched" role="region" aria-label="Battle launched">
              <Burst colors={['var(--ax-viz-violet)', 'var(--ax-viz-cyan)', 'var(--ax-warning-500)', 'var(--ax-viz-pink)']} count={34} seed={3} />
              <span className="hx-launched__icon"><IconRocket size={34} /></span>
              <span className="hx-launched__eyebrow">It’s on</span>
              <h2 className="hx-launched__title">{preview.title}</h2>
              <p className="hx-launched__sub">This is a preview of the creator flow — no market was created. During the hackathon, live battles are opened by the Hypewar team from real Twitch data.</p>
              <div className="hx-sharelink">
                <code>hypewar.fun/battles/{(a + '-vs-' + (isBattle ? b : threshold)).toLowerCase()}</code>
                <button type="button" className="ax-btn ax-btn--secondary ax-btn--sm" onClick={() => { navigator.clipboard?.writeText(`https://hypewar.fun/battles/${(a + '-vs-' + (isBattle ? b : threshold)).toLowerCase()}`).catch(() => {}); setToast('Link copied — paste it in chat'); }}>
                  <IconCopy size={14} /> Copy
                </button>
              </div>
              <div className="ax-cluster" style={{ gap: 'var(--ax-space-2)', justifyContent: 'center' }}>
                <button type="button" className="ax-btn ax-btn--secondary" onClick={reset}>Start another</button>
                <Link href="/" className="ax-btn ax-btn--primary"><span className="ax-btn__label">See all battles</span></Link>
              </div>
            </section>
          ) : (
            <section className="ax-card hx-builder" role="region" aria-label="Battle builder">
              <div className="hx-builder__stepper">
                <Stepper steps={STEPS} current={step} maxReached={maxReached} onGo={go} />
              </div>
              <form className="hx-builder__body" onSubmit={(e) => { e.preventDefault(); if (step < 2) { if (canNext) go(step + 1); } else launch(); }}>
                {step === 0 && (
                  <>
                    <fieldset className="hx-fs">
                      <legend>What kind of showdown?</legend>
                      <div className="hx-bigchips hx-bigchips--3">
                        {KINDS.map((x) => (
                          <label key={x.k} className={`hx-bigchip${kind === x.k ? ' is-on' : ''}`}>
                            <input type="radio" name="kind" value={x.k} checked={kind === x.k} onChange={() => pickKind(x.k)} className="ax-visually-hidden" />
                            <span className="hx-bigchip__icon">{x.icon}</span>
                            <b>{x.label}</b>
                            <small>{x.blurb}</small>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <fieldset className="hx-fs">
                      <legend>Platform</legend>
                      <div className="hx-chips">
                        {(['twitch', 'youtube'] as const).map((p) => (
                          <label key={p} className={`hx-chip${platform === p ? ' is-on' : ''}${kind === 'live_battle' && p !== 'twitch' ? ' is-disabled' : ''}`} style={{ '--cc': p === 'twitch' ? '#9146FF' : '#FF0033' } as CSSProperties}>
                            <input type="radio" name="platform" value={p} checked={platform === p} disabled={kind === 'live_battle' && p !== 'twitch'} onChange={() => { setPlatform(p); setMetricId(METRICS[p][0].id); }} className="ax-visually-hidden" />
                            {p === 'twitch' ? <IconTwitch size={16} /> : <IconYouTube size={16} />} {p === 'twitch' ? 'Twitch' : 'YouTube'}
                          </label>
                        ))}
                      </div>
                      {kind === 'live_battle' && <span className="hx-fs__hint">Live battles run on Twitch stream data.</span>}
                    </fieldset>
                    <fieldset className="hx-fs">
                      <legend>What are we measuring?</legend>
                      <div className="hx-bigchips">
                        {METRICS[platform].filter((x) => !(kind === 'over_under' && x.id === 'video_views_48h')).map((x) => (
                          <label key={x.id} className={`hx-bigchip hx-bigchip--row${metric.id === x.id ? ' is-on' : ''}`}>
                            <input type="radio" name="metric" value={x.id} checked={metric.id === x.id} onChange={() => setMetricId(x.id)} className="ax-visually-hidden" />
                            <span className="hx-bigchip__icon">{x.icon}</span>
                            <span><b>{x.label}</b><small>{x.blurb}</small></span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </>
                )}

                {step === 1 && (
                  <>
                    <div className={`hx-matchup${isBattle ? '' : ' is-solo'}`}>
                      <div className="ax-field">
                        <label className="ax-label" htmlFor="cb-a">{isBattle ? 'You' : 'Creator'}</label>
                        <div className="ax-input-group">
                          <span className="ax-input-group__addon">@</span>
                          <input id="cb-a" className={`ax-input${okA ? '' : ' is-invalid'}`} value={a} onChange={(e) => setA(e.target.value.trim().replace(/^@/, ''))} placeholder="yourchannel" aria-invalid={!okA} />
                        </div>
                      </div>
                      {isBattle && <span className="hx-matchup__vs" aria-hidden="true">VS</span>}
                      {isBattle ? (
                        <div className="ax-field">
                          <label className="ax-label" htmlFor="cb-b">Your rival</label>
                          <div className="ax-input-group">
                            <span className="ax-input-group__addon">@</span>
                            <input id="cb-b" className={`ax-input${okB ? '' : ' is-invalid'}`} value={b} onChange={(e) => setB(e.target.value.trim().replace(/^@/, ''))} placeholder="rivalchannel" aria-invalid={!okB} aria-describedby="cb-b-msg" />
                          </div>
                          {!okB && <span id="cb-b-msg" className="ax-field__message ax-error">Pick a different channel (3–25 letters, numbers or _).</span>}
                        </div>
                      ) : (
                        <div className="ax-field">
                          <label className="ax-label" htmlFor="cb-th">The line ({metric.unit})</label>
                          <input id="cb-th" className="ax-input ax-num" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value.replace(/\D/g, '').slice(0, 9))} aria-invalid={!okLine} />
                        </div>
                      )}
                    </div>
                    {isBattle && (
                      <fieldset className="hx-fs">
                        <legend>Verified rivals on {pLabel}</legend>
                        <div className="hx-chips">
                          {ROSTER.filter((c) => c.platform === platform && c.handle !== a).map((c) => (
                            <button key={c.handle} type="button" className={`hx-chip hx-chip--av${b === c.handle ? ' is-on' : ''}`} style={{ '--cc': c.color } as CSSProperties} aria-pressed={b === c.handle} onClick={() => setB(c.handle)}>
                              <span className="hx-chip__dot" aria-hidden="true">{c.displayName.slice(0, 1)}</span>@{c.handle}
                            </button>
                          ))}
                        </div>
                        <span className="hx-fs__hint">Your rival must be verified too before the battle opens.</span>
                      </fieldset>
                    )}
                    <fieldset className="hx-fs">
                      <legend>How long does it run?</legend>
                      <div className="hx-chips hx-chips--grid">
                        {DURATIONS.filter((d) => kind === 'live_battle' ? d.h <= 24 : true).map((d) => (
                          <label key={d.h} className={`hx-chip hx-chip--stack${hours === d.h ? ' is-on' : ''}`}>
                            <input type="radio" name="dur" value={d.h} checked={hours === d.h} onChange={() => setHours(d.h)} className="ax-visually-hidden" />
                            <b className="ax-num">{d.label}</b><small>{d.sub}</small>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </>
                )}

                {step === 2 && (
                  <>
                    <fieldset className="hx-fs">
                      <legend>Seed the pot (starting liquidity)</legend>
                      <div className="hx-chips hx-chips--grid">
                        {SEEDS.map((s) => (
                          <label key={s} className={`hx-chip hx-chip--stack${seed === s ? ' is-on' : ''}`}>
                            <input type="radio" name="seed" value={s} checked={seed === s} onChange={() => setSeed(s)} className="ax-visually-hidden" />
                            <b className="ax-num">{musdc(s, 0)}</b><small>{s >= 250 ? 'Deep' : s >= 100 ? 'Solid' : 'Starter'}</small>
                          </label>
                        ))}
                      </div>
                      <span className="hx-fs__hint">More liquidity = steadier odds for your fans. Returned to you at settlement, minus any imbalance.</span>
                    </fieldset>
                    <dl className="hx-review">
                      <div><dt><IconSwords size={14} /> Format</dt><dd>{KINDS.find((x) => x.k === kind)?.label} · {pLabel}</dd></div>
                      <div><dt><IconTarget size={14} /> Metric</dt><dd>{metric.label}</dd></div>
                      <div><dt><IconUsers size={14} /> Matchup</dt><dd>{isBattle ? `@${a} vs @${b}` : `@${a} over ${Number(threshold).toLocaleString('en-US')}`}</dd></div>
                      <div><dt><IconClock size={14} /> Runs</dt><dd>{durLabel}, opens in 10 min</dd></div>
                      <div><dt><IconCoins size={14} /> Your cut</dt><dd>1% of every trade</dd></div>
                    </dl>
                    <p className="hx-note"><IconInfo size={16} /> You and your linked wallets can’t bet on your own battle. Settled from the official {pLabel} API with hashes on Solana.</p>
                  </>
                )}

                <div className="hx-builder__nav">
                  {step > 0 ? (
                    <button type="button" className="ax-btn ax-btn--ghost" onClick={() => setStep(step - 1)}><IconArrowLeft size={16} /> Back</button>
                  ) : <span />}
                  {step < 2 ? (
                    <button type="submit" className="ax-btn ax-btn--primary ax-btn--lg" disabled={!canNext}>Next: {STEPS[step + 1].label} <IconArrowRight size={16} /></button>
                  ) : (
                    <button type="submit" className="hx-cta hx-cta--auto" style={{ '--sc': 'var(--ax-accent)' } as CSSProperties} disabled={phase === 'launching'} aria-busy={phase === 'launching'}>
                      {phase === 'launching' ? <><span className="ax-spinner ax-spinner--sm" aria-hidden="true" /> Deploying to Solana…</> : <><IconRocket size={18} /> Launch the battle</>}
                    </button>
                  )}
                </div>
              </form>
            </section>
          )}
        </div>

        <aside className="hx-create__preview" aria-label="Live preview">
          <span className="hx-preview-cap"><span className="hx-preview-cap__dot" aria-hidden="true" /> Live preview — what your fans will see</span>
          <Scoreboard m={preview} now={now} headingLevel={2} />
          <span className="hx-preview-cap">In the battle feed</span>
          <div className="hx-preview-card" inert><BattleCard m={preview} now={now} link={false} /></div>
        </aside>
      </div>

      {toast && <HwToast title={toast} onClose={closeToast} icon={<IconRocket size={18} />} />}
    </div>
  );
}
