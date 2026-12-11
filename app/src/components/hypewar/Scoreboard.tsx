'use client';
/*
 * Hypewar arena scoreboard — the hero of the battle page.
 * Head-to-head: glowing avatars, huge count-up numbers, VS core with a giant
 * countdown, momentum strip and a tug-of-war odds bar with payout multipliers.
 * Over/under & milestones: one creator vs the line, with a progress track and
 * a projection at close.
 */
import type { CSSProperties } from 'react';
import Link from 'next/link';
import { useRealBattles } from '../../hypewar/realBattles';
import type { Market, Side } from '../../hypewar/types';
import { KIND_LABEL, PLATFORM, compact, multiplier, oddsCaption, pct, isPeak, scoreOf, shortWhen } from '../../hypewar/format';
import { IconFlame, IconTrophy } from '../../hypewar/icons';
import { CreatorAvatar, CreatorName, DemoBadge, PlatformBadge } from './Bits';
import {
  GlowAvatar, IconTrendDown, IconTrendUp, LivePill, clockCells, momentum, outcomeLabel, projection, sideColor,
  useCountUp,
} from './ArenaKit';

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

export function Scoreboard({ m, now, headingLevel = 1 }: { m: Market; now: number | null; headingLevel?: 1 | 2 }) {
  const H = headingLevel === 1 ? 'h1' : 'h2';
  const live = m.status === 'live';
  const settled = m.status === 'settled';
  const last = m.series[m.series.length - 1];
  const target = m.status === 'upcoming' ? m.startTs : m.endTs;
  const urgent = now !== null && live && target - now < 15 * 60_000;
  const cells = clockCells(target, now);
  const colB = m.b ? m.b.color : 'var(--ax-danger-500)';
  // Dispute window or review: the result is in (or being checked) but not paid yet. Decided early = before the end.
  const checking = m.status === 'disputing' || m.status === 'review';
  const resultIn = m.status === 'disputing' && m.winner !== undefined;
  const early = checking && now !== null && now < m.endTs;
  // No countdown once the battle is over or decided: the caption says what happens next.
  const ended = settled || checking;
  const cap = settled ? 'Battle closed'
    : m.status === 'review' ? 'Under review'
    : resultIn ? (m.payoutAt && now !== null && now < m.payoutAt ? `${early ? 'Decided early' : 'Result in'} · winners paid from ${shortWhen(m.payoutAt, now)}` : 'Result in · paying out now')
    : checking ? 'Reading the final numbers'
    : m.status === 'upcoming' ? 'Starts in' : urgent ? 'Final minutes' : 'Ends in';

  return (
    <section
      className={`hx-arena${settled ? ' is-settled' : ''}`}
      role="region"
      aria-label="Scoreboard"
      style={{ '--ca': m.a.color, '--cb': colB, '--pa': PLATFORM[m.platform].color } as CSSProperties}
    >
      <div className="hx-arena__bg" aria-hidden="true" />

      <header className="hx-arena__top">
        <span className="hx-arena__tags">
          {live ? <LivePill /> : <span className={`ax-badge ax-badge--pill ${settled ? 'ax-badge--success ax-badge--soft' : 'ax-badge--neutral ax-badge--soft'}`}>{settled ? 'Final' : m.status === 'upcoming' ? 'Starting soon' : m.status === 'review' ? 'Under review' : resultIn ? 'Result in' : 'Checking'}</span>}
          <span className="hx-tag">{KIND_LABEL[m.kind]}</span>
          <PlatformBadge platform={m.platform} />
          {!m.real && <DemoBadge />}
        </span>
        <span className="hx-arena__metric">{m.metric}</span>
      </header>

      <H className="hx-arena__q">{m.question}</H>

      {m.b ? <HeadToHead m={m} /> : m.kind === 'go_live' ? <GoLiveStatus m={m} /> : m.kind === 'group_leg' ? <GroupStandings m={m} /> : <VsLine m={m} last={scoreOf(m, 'a') ?? last?.a ?? 0} />}

      <div className="hx-arena__core">
        <div className={`hx-clock${urgent ? ' is-urgent' : ''}`} role="timer" aria-label={ended ? cap : `${cap} ${cells.map((c) => `${c.v} ${c.l}`).join(' ')}`}>
          <span className="hx-clock__cap">{cap}</span>
          {!ended && (
            <span className="hx-clock__cells" aria-hidden="true">
              {cells.map((c, i) => (
                <span key={c.l} className="hx-clock__cellwrap">
                  {i > 0 && <span className="hx-clock__sep">:</span>}
                  <span className="hx-clock__cell"><b className="ax-num">{c.v}</b><small>{c.l}</small></span>
                </span>
              ))}
            </span>
          )}
          {(settled || m.status === 'disputing') && m.winner && (
            <span className="hx-clock__winner"><IconTrophy size={20} /> {outcomeLabel(m, m.winner)} takes it</span>
          )}
        </div>
      </div>

      {m.series.length > 1 && !settled && !resultIn && m.kind !== 'go_live' && m.kind !== 'group_leg' && <MomentumStrip m={m} />}
      {!settled && !resultIn && <TugOfWar m={m} />}
    </section>
  );
}

function HeadToHead({ m }: { m: Market }) {
  return (
    <div className="hx-h2h">
      <Fighter m={m} side="a" />
      <span className="hx-vs" aria-hidden="true"><span>VS</span></span>
      <Fighter m={m} side="b" />
    </div>
  );
}

function Fighter({ m, side }: { m: Market; side: Side }) {
  const c = side === 'a' ? m.a : m.b!;
  const s = m.series;
  const first = s[0];
  const last = s[s.length - 1];
  // Peak battles show each side's peak (what decides the result), others the latest reading.
  const raw = scoreOf(m, side) ?? 0;
  const base = first ? (side === 'a' ? first.a : (first.b ?? 0)) : 0;
  const shown = useCountUp(raw);
  const other = scoreOf(m, side === 'a' ? 'b' : 'a') ?? 0;
  const leading = !!last && raw > other;
  const won = m.winner === side;
  const lost = m.winner !== undefined && !won;
  const change = raw - base;

  return (
    <div className={`hx-fighter hx-fighter--${side}${lost ? ' is-lost' : ''}${won ? ' is-won' : ''}`} style={{ '--c': c.color } as CSSProperties}>
      <GlowAvatar c={c} size={104} live={m.status === 'live'} dim={lost} crown={won} />
      <CreatorName c={c} align="center" />
      <span className="hx-fighter__num ax-num" aria-label={`${c.displayName}: ${fmt(raw)} ${m.metricUnit}`}>
        {last ? fmt(shown) : '—'}
      </span>
      <span className="hx-fighter__unit">{isPeak(m) ? `peak ${m.metricUnit}` : m.real && m.metricUnit === 'followers' ? 'followers gained' : m.metricUnit}</span>
      <span className="hx-fighter__chips">
        {last && (
          <span className={`hx-delta ${change >= 0 ? 'is-up' : 'is-down'}`}>
            {change >= 0 ? <IconTrendUp size={14} /> : <IconTrendDown size={14} />}
            <span className="ax-num">{change >= 0 ? '+' : ''}{compact(change)}</span>
          </span>
        )}
        {leading && !m.winner && <span className="hx-lead"><IconFlame size={13} /> Leading</span>}
      </span>
    </div>
  );
}

/** Who peaks highest: every leg of the group — peak so far, model chance, link to bet on it. */
function GroupStandings({ m }: { m: Market }) {
  const all = useRealBattles(m.status === 'live' ? 30_000 : m.status === 'settled' ? null : 60_000) // legs settle after the end: keep reading until then;
  const legs = all.filter((x) => x.group?.pda === m.group?.pda).sort((x, y) => (x.group?.leg ?? 0) - (y.group?.leg ?? 0));
  const rows = legs.length ? legs : [m];
  const n = m.group?.names.length || rows.length;
  const peak = (x: Market) => scoreOf(x, 'a') ?? 0;
  const top = Math.max(1, ...rows.map(peak));
  return (
    <div className="hx-group" style={{ display: 'grid', gap: 'var(--ax-space-2)', padding: 'var(--ax-space-3) 0' }}>
      <span style={{ fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>One market per creator — the highest peak of the {n} pays Yes, the others pay No. Each creator opened at 1/{n}.</span>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ color: 'var(--ax-text-subtle)', fontSize: 'var(--ax-text-xs)', textAlign: 'left' }}><th>Creator</th><th style={{ textAlign: 'right' }}>Peak so far</th><th style={{ textAlign: 'right' }}>Model</th><th /></tr></thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.id} style={{ borderTop: '1px solid var(--ax-border-subtle)', fontWeight: x.id === m.id ? 800 : 500 }}>
              <td style={{ padding: '8px 0', display: 'flex', alignItems: 'center', gap: 8 }}>
                <CreatorAvatar c={x.a} size={28} ring="platform" />{x.a.displayName}{x.winner === 'a' && <IconTrophy size={14} />}
              </td>
              <td style={{ textAlign: 'right' }} className="ax-num">
                {compact(peak(x))}
                <span className="hw-progress" aria-hidden="true" style={{ display: 'block', marginLeft: 'auto', width: 90 }}><i style={{ width: `${(peak(x) / top) * 100}%` }} /></span>
              </td>
              <td style={{ textAlign: 'right' }} className="ax-num">{x.model ? pct(x.model.p) : '—'}</td>
              <td style={{ textAlign: 'right' }}>{x.id === m.id ? <span style={{ color: 'var(--ax-text-subtle)' }}>this market</span> : <Link href={`/battles/${x.id}`}>Pick {x.a.displayName}</Link>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Go-live: one channel, offline → live before the deadline. */
function GoLiveStatus({ m }: { m: Market }) {
  const t = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <div className="hx-golive" style={{ display: 'flex', alignItems: 'center', gap: 'var(--ax-space-4)', padding: 'var(--ax-space-3) 0' }}>
      <CreatorAvatar c={m.a} size={68} ring="platform" glow={Boolean(m.liveSince)} />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <b style={{ fontSize: 'var(--ax-text-xl)' }}>{m.a.displayName}</b>
        <span style={{ color: m.liveSince ? 'var(--ax-success-500)' : 'var(--ax-text-muted)', fontWeight: 700 }}>
          {m.liveSince ? `Went live ${t(m.liveSince)} — before the deadline` : 'Offline — not live yet'}
        </span>
        <span style={{ color: 'var(--ax-text-subtle)', fontSize: 'var(--ax-text-sm)' }}>Deadline {t(m.endTs)} · checked every {m.endTs - m.startTs <= 2 * 86_400_000 ? 'minute' : '5 minutes'} on the Twitch API (stream start time)</span>
      </span>
    </div>
  );
}

function VsLine({ m, last }: { m: Market; last: number }) {
  const line = m.threshold ?? 0;
  const shown = useCountUp(last);
  // A pace projection only makes sense for a running total (followers) while live: a peak is not a pace, and
  // stretching "viewers right now" over days drew a 3.8M projection on a 21k line.
  const proj = m.status === 'live' && !isPeak(m) ? projection(m) : null;
  const prog = line ? last / line : 0;
  const projP = proj && line ? proj / line : null;
  const scale = Math.min(2.5, Math.max(1.15, prog * 1.06, (projP ?? 0) * 1.08)); // track spans 0 .. scale x line
  const at = (v: number) => `${(v / scale) * 100}%`;
  const need = Math.max(0, line - last);
  const won = m.winner;

  return (
    <div className="hx-solo" style={{ '--c': m.a.color } as CSSProperties}>
      <div className="hx-solo__who">
        <GlowAvatar c={m.a} size={112} live={m.status === 'live'} crown={won === 'a'} />
        <CreatorName c={m.a} align="center" />
      </div>
      <div className="hx-solo__body">
        <div className="hx-solo__nums">
          <span className="hx-solo__now">
            <span className="hx-solo__cap">{isPeak(m) ? 'Peak so far' : 'Gained so far'}</span>
            <span className="hx-fighter__num ax-num" aria-label={`${fmt(last)} ${m.metricUnit}`}>{fmt(shown)}</span>
          </span>
          <span className="hx-solo__line">
            <span className="hx-solo__cap">The line</span>
            <span className="hx-solo__linev ax-num">{fmt(line)}</span>
          </span>
        </div>
        <div className="hx-track" role="img" aria-label={`${pct(prog)} of the way to ${fmt(line)} ${m.metricUnit}${proj ? `, projected ${fmt(proj)} at close` : ''}`}>
          <span className="hx-track__fill" style={{ width: at(Math.min(prog, scale)) }} />
          {projP !== null && projP <= scale && <span className="hx-track__proj" style={{ insetInlineStart: at(projP) }}><span className={projP / scale > 0.8 ? 'is-end' : undefined}>Projected {compact(proj!)}</span></span>}
          <span className="hx-track__line" style={{ insetInlineStart: at(1) }}><span>Line {compact(line)}</span></span>
        </div>
        <p className="hx-solo__say">
          {m.status !== 'live' && m.status !== 'upcoming' ? (
            <>Final {isPeak(m) ? 'peak' : 'value'}: <b className="ax-num">{fmt(last)}</b> vs line {fmt(line)} — {last > line ? 'Over' : last < line ? 'Under' : 'exactly on the line'}{won ? <> · <b>{won === 'a' ? 'Over' : 'Under'} won</b></> : ' · settling'}.</>
          ) : need > 0 ? (
            <>Needs <b className="ax-num">+{fmt(need)}</b> more {m.metricUnit}.{proj ? <> On this pace: <b className="ax-num">{compact(proj)}</b> at close {proj >= line ? '— clears the line.' : '— falls short.'}</> : null}</>
          ) : (
            isPeak(m)
              ? <>Peak cleared the line by <b className="ax-num">{fmt(last - line)}</b> — Over is locked in.</>
              : <>Over the line by <b className="ax-num">{fmt(last - line)}</b>. Can it hold?</>
          )}
        </p>
      </div>
    </div>
  );
}

function MomentumStrip({ m }: { m: Market }) {
  const mo = momentum(m);
  const pos = 50 - mo.score * 46; // side A sits on the left
  const leaderName = mo.leader ? outcomeLabel(m, mo.leader) : null;
  const text = m.b
    ? mo.leader
      ? <><b>{leaderName}</b> is surging — {mo.leader === 'a' ? `+${(mo.relA * 100).toFixed(1)}%` : `+${(mo.relB * 100).toFixed(1)}%`} in the last {mo.window} snapshots</>
      : <>Dead heat — nobody is pulling away</>
    : mo.score > 0.15 ? <>Climbing — <b>+{(mo.relA * 100).toFixed(1)}%</b> in the last {mo.window} snapshots</> : mo.score < -0.1 ? <>Cooling off — {(mo.relA * 100).toFixed(1)}% in the last {mo.window} snapshots</> : <>Holding steady</>;

  return (
    <div className="hx-momo" style={{ '--ca': sideColor(m, 'a'), '--cb': sideColor(m, 'b') } as CSSProperties}>
      <span className="hx-momo__cap">Momentum</span>
      <div className="hx-momo__track" role="meter" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={Math.round(mo.score * 100)} aria-label={m.b ? `Momentum: ${leaderName ?? 'even'}` : 'Momentum'}>
        <span className="hx-momo__half hx-momo__half--a" />
        <span className="hx-momo__half hx-momo__half--b" />
        <span className="hx-momo__mid" />
        <span className="hx-momo__puck" style={{ insetInlineStart: `${pos}%` }} />
      </div>
      <span className="hx-momo__text">{text}</span>
    </div>
  );
}

export function TugOfWar({ m, compactMode = false }: { m: Market; compactMode?: boolean }) {
  const a = m.priceA;
  const colA = sideColor(m, 'a');
  const colB = sideColor(m, 'b');
  return (
    <div className={`hx-tug${compactMode ? ' is-compact' : ''}`} style={{ '--split': `${a * 100}%`, '--ta': colA, '--tb': colB } as CSSProperties}>
      <div className="hx-tug__labels">
        <span className="hx-tug__side">
          <b className="ax-num">{pct(a)}</b>
          <span>{outcomeLabel(m, 'a', compactMode)}</span>
          {!compactMode && !m.picksClosed && <span className="hx-mult ax-num">{multiplier(a).toFixed(2)}x</span>}
        </span>
        {!compactMode && <span className="hx-tug__cap" title={m.picksClosed ? "Hypewar's estimate when picks closed" : m.traders === 0 ? (m.creator ? 'The creator\'s opening odds: they move with picks' : m.houseRepriced ? 'The house moved the odds to Hypewar\'s live estimate' : 'The odds move with picks and with Hypewar\'s live estimate') : undefined}>{oddsCaption(m)}</span>}
        <span className="hx-tug__side hx-tug__side--b">
          {!compactMode && !m.picksClosed && <span className="hx-mult ax-num">{multiplier(1 - a).toFixed(2)}x</span>}
          <span>{outcomeLabel(m, 'b', compactMode)}</span>
          <b className="ax-num">{pct(1 - a)}</b>
        </span>
      </div>
      <div className="hx-tug__bar" role="img" aria-label={m.picksClosed ? `Picks closed: ${outcomeLabel(m, 'a')} ${pct(a)}, ${outcomeLabel(m, 'b')} ${pct(1 - a)}` : `${outcomeLabel(m, 'a')} ${pct(a)} pays ${multiplier(a).toFixed(2)}x; ${outcomeLabel(m, 'b')} ${pct(1 - a)} pays ${multiplier(1 - a).toFixed(2)}x`}>
        <span className="hx-tug__a" />
        <span className="hx-tug__b" />
        <span className="hx-tug__knot" />
      </div>
    </div>
  );
}
