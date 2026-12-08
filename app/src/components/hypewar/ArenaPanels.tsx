'use client';
/*
 * Hypewar battle-page panels: race chart, hype meter (radial gauge), trust
 * panel (official source + on-chain evidence timeline + rules) and the social
 * activity feed. Built on Vireo cards, ApexChart, ax-gauge, ax-timeline, ax-list.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { ApexChart } from '../charts/ApexChart';
import type { Market, Trade } from '../../hypewar/types';
import { PLATFORM, compact, shortAddr, musdc, scoreOf, isPeak } from '../../hypewar/format';
import { IconCheck, IconClock, IconCoins, IconExternal, IconFile, IconFlame, IconShield, IconUsers } from '../../hypewar/icons';
import {
  FanAvatar, IconBlocks, IconBroadcast, IconChevronDown, IconHash, IconScale, ago, hypeScore, hypeTier, outcomeLabel,
  sideColor, useResolvedColors, useThemeKey,
} from './ArenaKit';

const explorer = (kind: 'address' | 'tx', id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;
// Fixed time zone so server and browser render the same text (no hydration mismatch).
const fmtDate = (t: number) => `${new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC`;
const sourceName = (m: Market) => (m.platform === 'twitch' ? 'Twitch Helix API' : m.platform === 'youtube' ? 'YouTube Data API v3' : `${PLATFORM[m.platform].label} API`);

/* ───────────────────────── race chart ───────────────────────── */

/** Chart points per side. Peak battles plot the running peak (what decides the result). */
function plotOf(m: Market, side: 'a' | 'b'): [number, number][] {
  let best = -Infinity;
  return m.series.map((p) => {
    const v = side === 'a' ? p.a : p.b ?? 0;
    if (!isPeak(m)) return [p.t, v];
    best = Math.max(best, v);
    return [p.t, best];
  });
}

export function RaceChart({ m }: { m: Market }) {
  const themeKey = useThemeKey();
  const cols = useResolvedColors([m.a.color, m.b?.color ?? m.a.color, 'var(--ax-warning-500)'], themeKey);
  const last = m.series[m.series.length - 1];
  const sa = scoreOf(m, 'a');
  const sb = scoreOf(m, 'b');
  const gap = last && m.b && sa !== null && sb !== null ? sa - sb : null; // peak battles: gap between peaks
  const leader = gap === null ? null : gap >= 0 ? m.a : m.b!;
  const span = m.series.length > 1 ? m.series[m.series.length - 1].t - m.series[0].t : 0;

  return (
    <section className="ax-card ax-card--bleed hx-race" role="region" aria-label="Race chart">
      <div className="ax-card__header">
        <div className="ax-card__titles">
          <span className="ax-card__eyebrow">{m.status === 'live' ? `Live from the ${sourceName(m)}` : `Final data from the ${sourceName(m)}`}</span>
          <h2 className="ax-card__title">The race</h2>
        </div>
        {last && (
          <span className="hx-race__lead" style={{ '--c': leader?.color ?? m.a.color } as CSSProperties}>
            {m.b && leader ? <><b>{leader.displayName}</b> up by <b className="ax-num">{compact(Math.abs(gap!))}</b></> : m.threshold ? <><b className="ax-num">{compact(last.a)}</b> / {compact(m.threshold)} line</> : null}
          </span>
        )}
      </div>
      <div className="ax-card__body">
        {m.series.length && cols ? (
          <ApexChart
            key={themeKey}
            type="area"
            height={300}
            legend="none"
            ariaLabel={`${m.metric} over time`}
            series={[
              { name: m.a.displayName, data: plotOf(m, 'a') },
              ...(m.b ? [{ name: m.b.displayName, data: plotOf(m, 'b') }] : []),
            ]}
            apex={{
              colors: m.b ? [cols[0], cols[1]] : [cols[0]],
              chart: { dropShadow: { enabled: true, top: 6, left: 0, blur: 10, opacity: 0.35 } } as never,
              xaxis: { type: 'datetime', tickAmount: 6, labels: { datetimeUTC: false, hideOverlappingLabels: true, rotate: 0, format: span > 86_400_000 ? 'dd MMM' : 'HH:mm' } },
              // Over / under: keep the line in view (the axis would otherwise stop at the data).
              yaxis: { labels: { formatter: (v: number) => compact(v) }, ...(m.threshold && !m.b ? (() => { const v = plotOf(m, 'a').map((p) => p[1]); const lo = Math.min(m.threshold, ...v); const hi = Math.max(m.threshold, ...v); const pad = Math.max(1, (hi - lo) * 0.25); return { min: Math.max(0, Math.floor(lo - pad)), max: Math.ceil(hi + pad) }; })() : {}) },
              stroke: { width: 3.5, curve: 'smooth' },
              fill: { type: 'gradient', gradient: { shadeIntensity: 0, opacityFrom: 0.42, opacityTo: 0, stops: [0, 95] } },
              grid: { padding: { left: 16, right: 16 } },
              markers: { size: 0, hover: { size: 6 } },
              tooltip: { x: { format: span > 86_400_000 ? 'dd MMM HH:mm' : 'HH:mm' } },
              ...(m.threshold ? { annotations: { yaxis: [{ y: m.threshold, borderColor: cols[2], strokeDashArray: 6, label: { text: `The line · ${compact(m.threshold)}`, borderColor: cols[2], style: { background: cols[2], color: '#111' } } }] } } : {}),
            }}
          />
        ) : m.series.length ? (
          <div className="ax-skeleton ax-skeleton--rect ax-skeleton--shimmer" style={{ height: 300, margin: 'var(--ax-space-4)' }} />
        ) : (
          <div className="hx-empty">
            <IconBroadcast size={30} />
            <b>The race hasn’t started</b>
            <span>Readings come every minute for battles up to 2 days, every 5–15 minutes for longer ones. Grab the early odds.</span>
          </div>
        )}
      </div>
      {m.b && (
        <div className="hx-race__legend">
          {[m.a, m.b].map((c) => (
            <span key={c.handle} style={{ '--c': c.color } as CSSProperties}><i />{c.displayName}</span>
          ))}
        </div>
      )}
    </section>
  );
}

/* ───────────────────────── hype meter ───────────────────────── */

export function HypeMeter({ m }: { m: Market }) {
  const themeKey = useThemeKey();
  const cols = useResolvedColors([m.a.color, sideColor(m, 'b'), 'var(--ax-border-strong)', 'var(--ax-text-strong)', 'var(--ax-text-subtle)'], themeKey);
  const h = hypeScore(m);
  const tier = hypeTier(h);
  const lastHour = m.trades.filter((t) => m.trades[0] && m.trades[0].t - t.t < 3_600_000).length;

  return (
    <section className="ax-card hx-hype" role="region" aria-label="Hype meter">
      <div className="ax-card__header">
        <div className="ax-card__titles">
          <span className="ax-card__eyebrow">{m.status === 'live' ? 'Crowd heat' : 'Final crowd heat'}</span>
          <h2 className="ax-card__title">Hype meter</h2>
        </div>
        <span className="hx-hype__tier" style={{ '--t': tier.tone } as CSSProperties}><IconFlame size={14} /> {m.status === 'live' ? tier.label : `Final · ${tier.label}`}</span>
      </div>
      <div className="ax-card__body ax-gauge">
        <div className="ax-gauge__chart hx-hype__chart" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={h} aria-label={`Hype ${h} out of 100: ${tier.label}`}>
          {cols ? (
            <ApexChart
              key={themeKey}
              type="radialBar"
              height={230}
              legend="none"
              ariaHidden
              series={[h]}
              apex={{
                colors: [cols[0]],
                plotOptions: {
                  radialBar: {
                    startAngle: -125, endAngle: 125, hollow: { size: '62%' },
                    track: { background: cols[2], strokeWidth: '100%' },
                    dataLabels: { name: { show: true, offsetY: 26, fontSize: '12px', color: cols[4] }, value: { offsetY: -12, color: cols[3], fontSize: '40px', fontWeight: 800, formatter: (v: number) => String(Math.round(v)) } },
                  },
                },
                fill: { type: 'gradient', gradient: { shade: 'dark', type: 'horizontal', gradientToColors: [cols[1]], stops: [0, 100] } },
                stroke: { lineCap: 'round' },
                labels: ['HYPE / 100'],
              }}
            />
          ) : (
            <div style={{ height: 230 }} />
          )}
        </div>
        <div className="ax-gauge__rows">
          <div className="ax-gauge__row"><span className="ax-gauge__row-label"><IconCoins size={13} /> Volume</span><span className="ax-gauge__row-value ax-num">{musdc(m.volume, 0)}</span></div>
          <div className="ax-gauge__row"><span className="ax-gauge__row-label"><IconUsers size={13} /> Fans in</span><span className="ax-gauge__row-value ax-num">{m.traders}</span></div>
          {/* Real battles carry no per-bet list (the pot and fans are counted from Solana), so a rate would always read 0. */}
          {m.trades.length > 0 && <div className="ax-gauge__row"><span className="ax-gauge__row-label"><IconFlame size={13} /> Picks / hr</span><span className="ax-gauge__row-value ax-num">{lastHour}</span></div>}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── trust panel ───────────────────────── */

export function TrustPanel({ m, now }: { m: Market; now: number | null }) {
  const [open, setOpen] = useState(false);
  const start = m.evidence?.find((e) => /start/i.test(e.label));
  const end = m.evidence?.find((e) => /end/i.test(e.label));
  const resolved = m.evidence?.find((e) => /^Resolved/.test(e.label));
  const ended = now !== null && now >= m.endTs;
  const settled = m.status === 'settled';

  const steps: { title: string; sub: React.ReactNode; state: 'done' | 'next' | 'todo'; icon: React.ReactNode }[] = [
    {
      title: 'Market opened on Solana',
      sub: m.marketPda ? <a href={explorer('address', m.marketPda)} target="_blank" rel="noreferrer" className="hx-hashlink">pm-AMM {shortAddr(m.marketPda)} <IconExternal size={12} /></a> : 'pm-AMM pool with seeded liquidity',
      state: m.status === 'upcoming' ? 'next' : 'done', icon: <IconBlocks size={14} />,
    },
    {
      title: 'Start snapshot hashed',
      sub: start ? <span className="hx-hash ax-num">sha256 {start.sha256}{start.memoSig && <> · <a href={explorer('tx', start.memoSig)} target="_blank" rel="noreferrer" className="hx-hashlink">memo <IconExternal size={12} /></a></>}{start.file && <> · <a href={start.file} target="_blank" rel="noreferrer" className="hx-hashlink">raw data <IconExternal size={12} /></a></>}</span> : `${fmtDate(m.startTs)}`,
      state: start || (m.status !== 'upcoming' && m.series.length) ? 'done' : 'todo', icon: <IconHash size={14} />,
    },
    {
      title: 'End snapshot hashed',
      sub: end ? <span className="hx-hash ax-num">sha256 {end.sha256}{end.memoSig && <> · <a href={explorer('tx', end.memoSig)} target="_blank" rel="noreferrer" className="hx-hashlink">memo <IconExternal size={12} /></a></>}{end.file && <> · <a href={end.file} target="_blank" rel="noreferrer" className="hx-hashlink">raw data <IconExternal size={12} /></a></>}</span> : `At ${fmtDate(m.endTs)}`,
      state: end || settled ? 'done' : m.status === 'live' ? 'next' : 'todo', icon: <IconHash size={14} />,
    },
    { title: 'Dispute window', sub: 'Time to report a wrong reading before payout; any admin override is logged with its reason', state: settled ? 'done' : ended ? 'next' : 'todo', icon: <IconScale size={14} /> },
    { title: 'Winners paid', sub: resolved?.memoSig ? <span className="hx-hash">resolved on pm-AMM · <a href={explorer('tx', resolved.memoSig)} target="_blank" rel="noreferrer" className="hx-hashlink">tx <IconExternal size={12} /></a> · claim from My picks</span> : '1 mUSDC per winning share, claim any time', state: settled ? 'done' : 'todo', icon: <IconCoins size={14} /> },
  ];

  return (
    <section className="ax-card hx-trust" role="region" aria-label="How this battle settles">
      <div className="hx-trust__hero">
        <span className="hx-trust__seal" aria-hidden="true"><IconShield size={30} /></span>
        <span>
          <span className="hx-trust__eyebrow">Provably fair</span>
          <h2 className="hx-trust__title">Settled by the official {PLATFORM[m.platform].label} API</h2>
          <span className="hx-trust__sub">One resolver, every input public and hashed on Solana.</span>
        </span>
      </div>
      <div className="hx-trust__pillars">
        <span><IconBroadcast size={16} /><b>Official data</b><small>{sourceName(m)}</small></span>
        <span><IconHash size={16} /><b>On-chain proof</b><small>SHA-256 via Memo</small></span>
        <span><IconScale size={16} /><b>Tie = review</b><small>An admin decides, publicly</small></span>
      </div>
      <ol className="ax-timeline hx-trust__tl">
        {steps.map((s) => (
          <li key={s.title} className={`ax-timeline__item${s.state === 'done' ? ' ax-timeline__item--success' : s.state === 'todo' ? ' ax-timeline__item--pending' : ''}${s.state === 'next' ? ' hx-tl-next' : ''}`}>
            <span className="ax-timeline__marker">{s.state === 'done' ? <IconCheck size={14} /> : s.icon}</span>
            <div className="ax-timeline__content">
              <p className="ax-timeline__title">{s.title}{s.state === 'next' && <span className="hx-tl-now">Up next</span>}</p>
              <span className="ax-timeline__time">{s.sub}</span>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" className="hx-trust__more" aria-expanded={open} aria-controls="hx-rules" onClick={() => setOpen((o) => !o)}>
        <IconFile size={15} /> The fine print <IconChevronDown size={16} style={{ marginInlineStart: 'auto', transform: open ? 'rotate(180deg)' : undefined, transition: 'transform .2s' }} />
      </button>
      {open && (
        <dl id="hx-rules" className="hx-rules">
          <dt>Metric</dt><dd>{m.metric}</dd>
          <dt>Window</dt><dd>{fmtDate(m.startTs)} → {fmtDate(m.endTs)}</dd>
          <dt>Source</dt><dd>{sourceName(m)} (official)</dd>
          <dt>Readings</dt><dd>Every minute for battles up to 2 days; every 5 min (viewers) or 15 min (followers) for longer ones</dd>
          {isPeak(m) && <><dt>Peak</dt><dd>The highest single reading counts, up to 2 min after the end</dd></>}
          {m.threshold !== undefined && <><dt>The line</dt><dd>Exactly on the line counts as Under.{isPeak(m) ? ' A peak above it decides Over at once and picks close.' : ''}</dd></>}
          <dt>Tie / missing data</dt><dd>Goes to review — we check the Twitch readings and post the result</dd><dt>Last 10%</dt><dd>No new picks (the on-chain market closes at 90%)</dd>
          <dt>Dispute window</dt><dd>60 min after the result, then winners are paid (never before the on-chain market closes)</dd>
          <dt>Creators</dt><dd>Not affiliated — real public Twitch numbers</dd>
        </dl>
      )}
    </section>
  );
}

/* ───────────────────────── social feed ───────────────────────── */

export function HypeFeed({ m, now, extra }: { m: Market; now: number | null; extra: Trade[] }) {
  const [filter, setFilter] = useState<'all' | 'a' | 'b'>('all');
  const all = useMemo(() => [...extra, ...m.trades], [extra, m.trades]);
  const list = filter === 'all' ? all : all.filter((t) => t.side === filter);
  const sumA = all.filter((t) => t.side === 'a').reduce((s, t) => s + t.usdc, 0);
  const sumB = all.filter((t) => t.side === 'b').reduce((s, t) => s + t.usdc, 0);
  const tot = sumA + sumB || 1;
  const biggest = all.reduce((mx, t) => Math.max(mx, t.usdc), 0);

  return (
    <section className="ax-card hx-feed" role="region" aria-label="Hype feed">
      <div className="ax-card__header">
        <div className="ax-card__titles">
          <span className="ax-card__eyebrow">{m.traders} {m.traders === 1 ? 'fan' : 'fans'} · {musdc(m.volume, m.volume > 0 && m.volume < 10 ? 2 : 0)} in the pot</span>
          <h2 className="ax-card__title">The crowd</h2>
        </div>
        {all.length > 0 && <div className="ax-tabs ax-tabs--pill hx-feed__tabs">
          <div className="ax-tabs__list" role="tablist" aria-label="Filter picks by side">
            {([['all', 'All'], ['a', outcomeLabel(m, 'a', true)], ['b', outcomeLabel(m, 'b', true)]] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} className={`ax-tabs__tab${filter === k ? ' is-active' : ''}`} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
        </div>}
      </div>

      {m.trades.length > 0 && (
        <div className="hx-split" style={{ '--sa': `${(sumA / tot) * 100}%`, '--ca': sideColor(m, 'a'), '--cb': sideColor(m, 'b') } as CSSProperties}>
          <div className="hx-split__bar" role="img" aria-label={`Money on ${outcomeLabel(m, 'a')}: ${musdc(sumA, 0)}; on ${outcomeLabel(m, 'b')}: ${musdc(sumB, 0)}`}><i /><i /></div>
          <div className="hx-split__labels">
            <span><b className="ax-num">{musdc(sumA, 0)}</b> on {outcomeLabel(m, 'a', true)}</span>
            <span><b className="ax-num">{musdc(sumB, 0)}</b> on {outcomeLabel(m, 'b', true)}</span>
          </div>
        </div>
      )}

      <ul className="hx-feed__list" role="log" aria-label="Recent picks">
        {list.map((t) => {
          const whale = t.usdc >= 35 || (t.usdc === biggest && biggest > 0);
          const mine = t.wallet === 'You';
          const c = sideColor(m, t.side);
          return (
            <li key={t.id} className={`hx-feed__item${mine ? ' is-mine' : ''}`} style={{ '--c': c } as CSSProperties}>
              {mine ? <span className="hx-fan hx-fan--you" aria-hidden="true">YOU</span> : <FanAvatar wallet={t.wallet} />}
              <span className="hx-feed__text">
                <span>
                  <b className="hx-feed__who">{mine ? 'You' : t.wallet}</b> picked{' '}
                  <span className="hx-sidechip">{outcomeLabel(m, t.side, true)}</span> with <b className="ax-num">{musdc(t.usdc)}</b>
                  {whale && !mine && <span className="hx-whale"><IconFlame size={12} /> Big pick</span>}
                </span>
                <span className="hx-feed__meta">
                  <IconClock size={12} /> {now === null ? '—' : ago(now - t.t)} · at {Math.round(t.price * 100)}% · to win <span className="ax-num">{musdc((t.usdc * 0.98) / t.price)}</span>
                </span>
              </span>
            </li>
          );
        })}
        {m.trades.length === 0 && m.traders > 0 && (
          // Real battles: the per-bet list isn't loaded, but the fans and pot are counted from Solana — kept after your
          // own bet is added above, so it doesn't look like yours is the only one.
          <li className="hx-empty">
            <IconUsers size={28} />
            <b>{m.traders} {m.traders === 1 ? 'fan' : 'fans'} picked a side with {musdc(m.volume, m.volume < 10 ? 2 : 0)}</b>
            <span>
              Every pick is a Solana transaction.
              {m.marketPda && <>{' '}<a href={explorer('address', m.marketPda)} target="_blank" rel="noreferrer" className="hw-link">See them on the explorer <IconExternal size={12} /></a></>}
            </span>
          </li>
        )}
        {list.length === 0 && !(m.trades.length === 0 && m.traders > 0) && (
          <li className="hx-empty">
            <IconUsers size={28} />
            <b>{m.status === 'live' ? 'No picks yet' : m.status === 'upcoming' ? 'Opens soon' : 'No one called this one'}</b>
            <span>{m.status === 'live' ? 'Be the first name on the board.' : m.status === 'upcoming' ? 'Picks open when the battle starts.' : 'This battle closed without picks from the crowd.'}</span>
          </li>
        )}
      </ul>
    </section>
  );
}
