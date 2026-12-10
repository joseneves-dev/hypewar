'use client';
/*
 * Battle card — the unit of the arena. Creator-tinted banner, big avatars with
 * platform rings, per-side odds + multipliers, momentum, pot front and centre.
 * Live cards get an animated glow edge (hypewar.css, disabled under reduced motion).
 */
import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { Market } from '../../hypewar/types';
import { compact, dayTime, isPeak, multiplier, pct, scoreOf, musdc } from '../../hypewar/format';
import { IconTrophy, IconUsers } from '../../hypewar/icons';
import { Countdown, CreatorAvatar, CreatorName, DemoBadge, HotBadge, KindBadge, Momentum, OddsBar, PlatformBadge, StatusBadge, heatOf } from './Bits';
import { resultText } from './ArenaKit';

/** link=false: a picture of a card (the Create-a-battle preview), not a link to a battle page. */
export function BattleCard({ m, now, variant = 'default', link = true }: { m: Market; now: number | null; variant?: 'default' | 'compact'; link?: boolean }) {
  const settled = m.status === 'settled';
  const live = m.status === 'live';
  // Result known (some over/unders are decided before the end), waiting for the dispute window: show it, not odds.
  const decided = !settled && m.status === 'disputing' && Boolean(m.winner);
  const last = m.series[m.series.length - 1];
  // Score that decides the market (peak so far / gain), not just the latest reading.
  const scoreA = scoreOf(m, 'a') ?? last?.a ?? 0;
  const heat = heatOf(m);
  const small = variant === 'compact';
  const av = small ? 52 : 64;
  const cls = ['hw-bcard', live && 'hw-bcard--live', heat === 2 && 'hw-bcard--fire', small && 'hw-bcard--compact'].filter(Boolean).join(' ');
  const tint = { '--hw-a': m.a.color, '--hw-b': (m.b ?? m.a).color } as CSSProperties;

  const body = (
      <div className="hw-bcard__inner">
        {/* banner: tinted by both creators */}
        <div className="hw-bcard__banner">
          <div className="hw-bcard__top">
            <span className="ax-cluster" style={{ gap: 'var(--ax-space-1)' }}>
              <StatusBadge m={m} />
              {!m.real && <span className="ax-badge ax-badge--soft ax-badge--warning ax-badge--pill" title="Fictional creators and numbers, not tradable">Demo</span>}
              {m.real && <HotBadge heat={heat} />}
              {!small && heat === 0 && <KindBadge m={m} />}
            </span>
            <Countdown m={m} now={now} />
          </div>

          {m.b ? (
            <div className="hw-bcard__vs">
              <span className={`hw-bcard__side${settled && m.winner !== 'a' ? ' is-out' : ''}`}>
                <CreatorAvatar c={m.a} size={av} ring="platform" glow={live} />
                <CreatorName c={m.a} align="center" />
                {!settled && m.status !== 'upcoming' && <span className="hw-bcard__sidepct ax-num">{pct(m.priceA)}</span>}
              </span>
              <span className="hw-vs hw-vs--sm" aria-hidden="true">VS</span>
              <span className={`hw-bcard__side${settled && m.winner !== 'b' ? ' is-out' : ''}`}>
                <CreatorAvatar c={m.b} size={av} ring="platform" glow={live} />
                <CreatorName c={m.b} align="center" />
                {!settled && m.status !== 'upcoming' && <span className="hw-bcard__sidepct ax-num">{pct(1 - m.priceA)}</span>}
              </span>
            </div>
          ) : (
            <div className="hw-bcard__solo">
              <CreatorAvatar c={m.a} size={av} ring="platform" glow={live} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                <CreatorName c={m.a} />
                {m.kind === 'group_leg' && m.group ? (
                  <span className="hw-bcard__target">
                    Top peak of <b className="ax-num">{m.group.names.length}</b>
                    {last && <span className="hw-bcard__now"> · peak <b className="ax-num">{compact(scoreA)}</b></span>}
                  </span>
                ) : m.kind === 'go_live' ? (
                  <span className="hw-bcard__target">
                    {m.liveSince ? <>Live since <b className="ax-num">{new Date(m.liveSince).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...(now === null ? { timeZone: 'UTC' } : {}) })}{now === null ? ' UTC' : ''}</b></> : <>Offline · deadline <b className="ax-num">{dayTime(m.endTs, now === null)}</b></>}
                  </span>
                ) : <>
                <span className="hw-bcard__target">
                  Line <b className="ax-num">{compact(m.threshold ?? 0)}</b>
                  {last && <span className="hw-bcard__now"> · {live ? (isPeak(m) ? 'peak' : 'now') : m.status === 'settled' ? 'final' : isPeak(m) ? 'peak' : 'so far'} <b className="ax-num">{compact(scoreA)}</b></span>}
                </span>
                {last && m.threshold ? (
                  <span className="hw-progress" aria-hidden="true"><i style={{ width: `${Math.min(100, (scoreA / m.threshold) * 100)}%` }} /></span>
                ) : null}
                </>}
              </span>
            </div>
          )}
        </div>

        <div className="hw-bcard__body">
          <p className="hw-bcard__q">{m.question}</p>

          {settled || decided ? (
            <div className="hw-bcard__winner">
              <IconTrophy size={16} />
              {m.winner ? resultText(m, m.winner) : 'Result pending'}{decided && ' · paying out soon'}
            </div>
          ) : (
            <OddsBar m={m} showMultipliers={!small && m.status !== 'upcoming'} />
          )}

          {!small && <Momentum m={m} />}

          <div className="hw-bcard__foot">
            <span className="hw-pot">
              <span className="hw-pot__label">{settled ? 'Total picked' : 'Pot'}</span>
              <span className="hw-pot__value ax-num">{musdc(m.volume, 0)}</span>
            </span>
            <span className="ax-cluster" style={{ gap: 'var(--ax-space-2)', justifyContent: 'flex-end' }}>
              <span className="hw-meta" title="Traders"><IconUsers size={14} /><span className="ax-num">{m.traders}</span></span>
              {live && !m.picksClosed && (
                <span className="hw-meta" title="Best payout per 1 mUSDC staked (underdog)">
                  <span className="ax-num">{multiplier(Math.min(m.priceA, 1 - m.priceA)).toFixed(2)}x</span>
                </span>
              )}
              {!small && !m.real && <DemoBadge />}
              <PlatformBadge platform={m.platform} />
            </span>
          </div>
        </div>
      </div>
  );
  return link
    ? <Link href={`/battles/${m.id}`} className={cls} style={tint} aria-label={`${m.title}. ${m.question}`}>{body}</Link>
    : <div className={cls} style={tint}>{body}</div>;
}
