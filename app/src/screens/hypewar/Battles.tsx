'use client';
/*
 * Hypewar — home: the arena. Hype intro band + live bet ticker, a big featured
 * battle hero, rails (trending / ending soon / biggest pots), the Over / under section
 * (one creator vs a line), leaderboards and the filterable grid of head-to-head battles.
 */
import { Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { BattleCard } from '../../components/hypewar/BattleCard';
import { IconTarget, outcomeLabel, sideColor } from '../../components/hypewar/ArenaKit';
import { BigCountdown, CreatorAvatar, CreatorName, HotBadge, LiveDot, Momentum, OddsBar, PlatformIcon, RaceSpark, heatOf } from '../../components/hypewar/Bits';
import { CREATORS, MARKETS, RECENT_WINS, TOP_PREDICTORS } from '../../hypewar/mock';
import { PLATFORM, compact, multiplier, pct, usd, scoreOf, isPeak } from '../../hypewar/format';
import { useNow } from '../../hypewar/useNow';
import { useRealBattles } from '../../hypewar/realBattles';
import { useChainMarket } from '../../hypewar/useChainMarket';
import { useChainPrices } from '../../hypewar/useChainPrices';
import {
  IconArrowRight, IconBolt, IconCoins, IconCrown, IconEye, IconFlame, IconHourglass, IconPlus, IconRocket,
  IconShield, IconSparkles, IconSwords, IconTrophy, IconUsers,
} from '../../hypewar/icons';
import type { Market, Platform, Side } from '../../hypewar/types';

/** Hero button text when betting is closed. */
const ctaFor = (m: Market) => (m.status === 'upcoming' ? 'Preview battle' : m.status === 'settled' ? 'See result & evidence' : 'Watch settlement');

type Filter = 'all' | 'live' | 'upcoming' | 'settled';
type Rail = 'trending' | 'ending' | 'pots';

export function Battles() {
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('all');

  const [platform, setPlatform] = useState<'all' | Platform>('all');
  const [rail, setRail] = useState<Rail>('trending');

  // Real Twitch battles (API + pm-AMM) first, then the demo battles.
  const realBattles = useRealBattles();
  const merged = useMemo(() => [...realBattles, ...MARKETS], [realBattles]);
  // Cards show the live on-chain odds (one batched API call), not the demo numbers.
  const ALL = useChainPrices(merged);

  // Hero: always a real battle when there is one (live → upcoming → the latest settled, with its evidence),
  // so a first visit never dead-ends on a non-tradable demo. Demo only if no real battle exists at all.
  const real = ALL.filter((m) => m.real);
  const featured =
    real.find((m) => m.status === 'live' && m.b) ?? real.find((m) => m.status === 'live') ??
    real.find((m) => m.status === 'upcoming') ?? real[0] ??
    ALL.find((m) => m.status === 'live' && m.kind === 'live_battle') ?? ALL[0];
  const live = ALL.filter((m) => m.status === 'live');
  const livePot = live.reduce((s, m) => s + m.volume, 0);
  const totalTraders = ALL.reduce((s, m) => s + m.traders, 0);

  const order: Record<Market['status'], number> = { live: 0, disputing: 1, review: 1, upcoming: 2, settled: 3, refunded: 4 };
  const byRelevance = (a: Market, b: Market) => Number(Boolean(b.real)) - Number(Boolean(a.real)) || order[a.status] - order[b.status] || a.endTs - b.endTs;
  // Head-to-head battles live in the arena; one-creator lines get their own section.
  const BATTLES = useMemo(() => ALL.filter((m) => m.b), [ALL]);
  const LINES = useMemo(() => ALL.filter((m) => !m.b).sort(byRelevance), [ALL]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    return BATTLES.filter((m) => (filter === 'all' ? true : filter === 'settled' ? ['settled', 'refunded', 'disputing', 'review'].includes(m.status) : m.status === filter))
      .filter((m) => platform === 'all' || m.platform === platform)
      .sort(byRelevance);
  }, [BATTLES, filter, platform]); // eslint-disable-line react-hooks/exhaustive-deps

  const rails: Record<Rail, Market[]> = useMemo(() => ({
    trending: [...live].sort((a, b) => Number(Boolean(b.real)) - Number(Boolean(a.real)) || heatOf(b) - heatOf(a) || b.traders - a.traders),
    ending: [...live].sort((a, b) => a.endTs - b.endTs),
    pots: ALL.filter((m) => m.volume > 0 && m.status === 'live').sort((a, b) => b.volume - a.volume),
  }), [live, ALL]);

  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: BATTLES.length },
    { id: 'live', label: 'Live', count: BATTLES.filter((m) => m.status === 'live').length },
    { id: 'upcoming', label: 'Upcoming', count: BATTLES.filter((m) => m.status === 'upcoming').length },
    { id: 'settled', label: 'Finished', count: BATTLES.filter((m) => ['settled', 'refunded', 'disputing', 'review'].includes(m.status)).length },
  ];
  const platforms = Array.from(new Set(BATTLES.map((m) => m.platform)));

  return (
    <div className="hw-home">
      <Suspense fallback={null}><FilterFromUrl onFilter={setFilter} /></Suspense>
      {/* ── Intro band ── */}
      <header className="hw-intro">
        <div className="hw-intro__copy">
          <p className="hw-eyebrow"><IconSparkles size={14} /> Season 0 · creator battles on Solana</p>
          <h1 className="hw-intro__title">
            Who will <span className="hw-gradtext">outhype</span> who?
          </h1>
          <p className="hw-intro__lede">Pick a creator, back the hype, cash the receipts. Every battle settles on public numbers with on-chain evidence.</p>
          <div className="hw-intro__actions">
            <a className="ax-btn ax-btn--primary hw-btn-pop" href="#arena">
              <IconSwords className="ax-btn__icon" />
              <span className="ax-btn__label">Enter the arena</span>
            </a>
            <Link className="ax-btn ax-btn--secondary hw-btn-pop" href="/create">
              <IconPlus className="ax-btn__icon" />
              <span className="ax-btn__label">Start a battle</span>
            </Link>
          </div>
        </div>
        <dl className="hw-intro__stats">
          <div className="hw-stat">
            <dt><IconFlame size={14} /> Live now</dt>
            <dd className="ax-num">{live.length}</dd>
          </div>
          <div className="hw-stat">
            <dt><IconCoins size={14} /> On the line</dt>
            <dd className="ax-num">{usd(livePot, 0)}</dd>
          </div>
          <div className="hw-stat">
            <dt><IconUsers size={14} /> Fans in</dt>
            <dd className="ax-num">{totalTraders.toLocaleString('en-US')}</dd>
          </div>
        </dl>
      </header>

      <BetTicker />

      <div className="ax-dash-grid">
        <LiveHero m={featured} now={now} />

        {/* ── Top predictors ── */}
        <section className="ax-card ax-col--4 hw-board" aria-labelledby="hw-predictors">
          <div className="ax-card__header">
            <div className="ax-card__titles">
              <span className="ax-card__eyebrow">This week</span>
              <h2 className="ax-card__title" id="hw-predictors">Hype board</h2>
            </div>
            <span className="hw-chip"><IconCrown size={14} /> Top predictors</span>
          </div>
          <div className="ax-card__body" style={{ paddingTop: 0 }}>
            <ol className="ax-ranklist hw-ranklist">
              {TOP_PREDICTORS.map((p, i) => (
                <li key={p.wallet} className="ax-ranklist__item">
                  <span className={`ax-ranklist__rank hw-rank hw-rank--${i + 1}`}>{i + 1}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--ax-space-3)', minWidth: 0 }}>
                    <WalletAvatar wallet={p.wallet} />
                    <span style={{ minWidth: 0 }}>
                      <span className="ax-ranklist__label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="ax-text-truncate" style={{ fontFamily: 'var(--ax-font-mono)' }}>{p.wallet}</span>
                        {p.streak >= 4 && <span className="hw-streak" title={`${p.streak} wins in a row`}><IconFlame size={11} />{p.streak}</span>}
                      </span>
                      <span className="ax-ranklist__meta">{pct(p.winRate)} hit rate · {p.bets} bets</span>
                    </span>
                  </span>
                  <span className="ax-ranklist__value hw-up">+{usd(p.pnl, 0)}</span>
                  <span className="ax-ranklist__bar hw-bar"><i style={{ width: `${(p.pnl / TOP_PREDICTORS[0].pnl) * 100}%` }} /></span>
                </li>
              ))}
            </ol>
          </div>
          <div className="hw-promo">
            <span className="hw-promo__icon" aria-hidden="true"><IconBolt size={18} /></span>
            <span className="hw-promo__text">
              <b>Call it early.</b> Odds move with every bet. First fans in lock the fattest multipliers.
            </span>
          </div>
          <div className="ax-card__footer hw-board__foot">
            <Link href="/portfolio" className="hw-link">Your bets <IconArrowRight size={14} /></Link>
          </div>
        </section>

        {/* ── Rails ── */}
        <section className="ax-col--12 hw-rails" aria-labelledby="hw-rails-title">
          <div className="hw-section-head">
            <h2 className="hw-section-title" id="hw-rails-title"><IconRocket size={20} /> Heating up</h2>
            <div className="hw-seg" role="group" aria-label="Rail">
              {([
                ['trending', 'Trending', IconFlame],
                ['ending', 'Ending soon', IconHourglass],
                ['pots', 'Biggest pots', IconCoins],
              ] as const).map(([id, label, Ico]) => (
                <button key={id} type="button" className="hw-seg__btn" aria-pressed={rail === id} onClick={() => setRail(id)}>
                  <Ico size={14} /> {label}
                </button>
              ))}
            </div>
          </div>
          <div className="hw-rail" tabIndex={0} aria-label={`${rail === 'trending' ? 'Trending' : rail === 'ending' ? 'Ending soon' : 'Biggest pots'} battles, scroll horizontally`}>
            {rails[rail].map((m) => (
              <div key={m.id} className="hw-rail__item">
                <BattleCard m={m} now={now} variant="compact" />
              </div>
            ))}
          </div>
        </section>

        {/* ── Over / under: one creator vs a number ── */}
        {LINES.length > 0 && (
          <section id="lines" className="ax-col--12 hw-rails" aria-labelledby="hw-lines-title">
            <div className="hw-section-head">
              <div>
                <h2 className="hw-section-title" id="hw-lines-title"><IconTarget size={20} /> Over / under</h2>
                <p style={{ margin: '4px 0 0', color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)' }}>One creator against a line. Will they clear it — or fall short?</p>
              </div>
            </div>
            <div className="hw-rail" tabIndex={0} aria-label="Over / under markets, scroll horizontally">
              {LINES.map((m) => (
                <div key={m.id} className="hw-rail__item">
                  <BattleCard m={m} now={now} variant="compact" />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ── All battles ── */}
        <section id="arena" className="ax-col--12 hw-arena" aria-labelledby="hw-arena-title">
          <div className="hw-section-head">
            <h2 className="hw-section-title" id="hw-arena-title"><IconSwords size={20} /> The arena</h2>
            <div className="hw-filters">
              <div className="hw-seg" role="group" aria-label="Status">
                {tabs.map((t) => (
                  <button key={t.id} type="button" className="hw-seg__btn" onClick={() => { setFilter(t.id); window.history.replaceState(null, '', t.id === 'all' ? '/#arena' : `/?filter=${t.id}#arena`); }} aria-pressed={filter === t.id}>
                    {t.id === 'live' && <span className="hw-live__dot" aria-hidden="true" />}
                    {t.label}
                    <span className="hw-seg__count ax-num">{t.count}</span>
                  </button>
                ))}
              </div>
              <div className="hw-seg" role="group" aria-label="Platform">
                <button type="button" className="hw-seg__btn" aria-pressed={platform === 'all'} onClick={() => setPlatform('all')}>All</button>
                {platforms.map((p) => (
                  <button key={p} type="button" className="hw-seg__btn" aria-pressed={platform === p} onClick={() => setPlatform(p)} aria-label={PLATFORM[p].label} title={PLATFORM[p].label}>
                    <PlatformIcon platform={p} size={15} />
                    <span className="hw-seg__hide-sm">{PLATFORM[p].label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="hw-grid">
            {list.map((m) => <BattleCard key={m.id} m={m} now={now} />)}
            {list.length === 0 && (
              <div className="hw-empty">
                <IconSwords size={28} />
                <p>No battles here yet. Be the one who starts it.</p>
                <Link className="ax-btn ax-btn--primary ax-btn--sm" href="/create"><span className="ax-btn__label">Start a battle</span></Link>
              </div>
            )}
          </div>
        </section>

        <TopCreators />

        {/* ── How it works ── */}
        <section className="ax-card ax-col--6 hw-how" aria-labelledby="hw-how-title">
          <div className="ax-card__header">
            <div className="ax-card__titles">
              <span className="ax-card__eyebrow">60-second version</span>
              <h2 className="ax-card__title" id="hw-how-title">How the war works</h2>
            </div>
          </div>
          <div className="ax-card__body" style={{ paddingTop: 0 }}>
            <ol className="hw-steps">
              <li>
                <span className="hw-steps__n">1</span>
                <span><b>Pick a fight.</b> Peak viewers tonight, followers this week, views on the next drop.</span>
              </li>
              <li>
                <span className="hw-steps__n">2</span>
                <span><b>Back your creator.</b> Buy a side in USDC. The odds move with every bet, early fans get the best multiplier.</span>
              </li>
              <li>
                <span className="hw-steps__n">3</span>
                <span><b>Cash the receipts.</b> Snapshots are hashed and posted on-chain; anyone can check the result before payout.</span>
              </li>
            </ol>
            <Link href="/verify" className="hw-link"><IconShield size={14} /> See how results are verified <IconArrowRight size={14} /></Link>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ───────────────────────────── Featured hero ───────────────────────────── */

function FeaturedHero({ m, now }: { m: Market; now: number | null }) {
  const last = m.series[m.series.length - 1];
  const watching = last && isPeak(m) && m.status === 'live' ? last.a + (last.b ?? 0) : 0;
  const style = { '--hw-a': m.a.color, '--hw-b': (m.b ?? m.a).color } as CSSProperties;

  const renderSide = (side: Side) => {
    const c = side === 'a' ? m.a : m.b!;
    const p = side === 'a' ? m.priceA : 1 - m.priceA;
    const metricNow = scoreOf(m, side) ?? undefined;
    return (
      <div className={`hw-hero__side hw-hero__side--${side}`} style={{ '--hw-c': c.color } as CSSProperties}>
        <CreatorAvatar c={c} size={112} ring="platform" glow />
        <CreatorName c={c} align="center" />
        {metricNow !== undefined && (
          <span className="hw-hero__metric"><b className="ax-num">{compact(metricNow)}</b> {m.metricUnit} {isPeak(m) ? (m.status === 'live' ? 'peak' : 'final peak') : m.real && m.metricUnit === 'followers' ? 'gained' : 'now'}</span>
        )}
        <span className="hw-hero__pct ax-num">{pct(p)}</span>
        <span className="hw-hero__pays">pays <b className="ax-num">{multiplier(p).toFixed(2)}x</b></span>
        <Link href={`/battles/${m.id}?side=${side}`} className="hw-pick hw-btn-pop" aria-label={m.status === 'live' ? `Back ${c.displayName}` : `See ${m.question}`}>
          <IconBolt size={16} />
          <span className="ax-text-truncate">{m.status === 'live' ? <>Back<span className="hw-pick__name"> {c.displayName}</span></> : ctaFor(m)}</span>
        </Link>
      </div>
    );
  };

  // Over / under: the two outcomes are Over and Under the line, the creator sits in the middle.
  const renderPick = (side: Side) => {
    const p = side === 'a' ? m.priceA : 1 - m.priceA;
    const label = outcomeLabel(m, side);
    return (
      <div className={`hw-hero__side hw-hero__side--${side}`} style={{ '--hw-c': sideColor(m, side) } as CSSProperties}>
        <span className="hw-hero__metric" style={{ fontSize: 'var(--ax-text-lg)', fontWeight: 800, color: sideColor(m, side) }}>{side === 'a' ? '▲' : '▼'} {label}</span>
        <span className="hw-hero__pct ax-num">{pct(p)}</span>
        <span className="hw-hero__pays">pays <b className="ax-num">{multiplier(p).toFixed(2)}x</b></span>
        <Link href={`/battles/${m.id}?side=${side}`} className="hw-pick hw-btn-pop" aria-label={m.status === 'live' ? `Bet ${label}` : `${ctaFor(m)}: ${m.question}`}>
          <IconBolt size={16} />
          <span className="ax-text-truncate">{m.status === 'live' ? <>Bet<span className="hw-pick__name"> {outcomeLabel(m, side, true)}</span></> : ctaFor(m)}</span>
        </Link>
      </div>
    );
  };
  const nowA = scoreOf(m, 'a');
  const isLive = m.status === 'live';
  const winnerName = m.winner ? (m.b ? (m.winner === 'a' ? m.a : m.b).displayName : outcomeLabel(m, m.winner)) : '';

  return (
    <section className="hw-hero ax-col--8" style={style} aria-labelledby="hw-hero-title">
      <div className="hw-hero__bg" aria-hidden="true"><i /></div>
      <div className="hw-hero__top">
        <span className="ax-cluster" style={{ gap: 'var(--ax-space-2)' }}>
          {isLive ? <LiveDot label="Live now" /> : <span className="hw-chip hw-chip--glass">{m.status === 'upcoming' ? 'Starts soon' : m.winner ? `Settled · ${winnerName} won` : 'Settling'}</span>}
          <span className="hw-chip hw-chip--glass"><IconFlame size={14} /> {m.b ? 'Featured battle' : 'Featured over / under'}</span>
          {m.real ? <span className="hw-chip hw-chip--glass">Real · Twitch data</span> : <span className="hw-chip hw-chip--glass" style={{ color: 'var(--ax-warning-500)' }}>Demo · fictional</span>}
          <HotBadge m={m} />
        </span>
        {watching > 0 && <span className="hw-chip hw-chip--glass"><IconEye size={14} /><span className="ax-num">{compact(watching)}</span> watching</span>}
      </div>

      <h2 className="hw-hero__title" id="hw-hero-title">{m.question}</h2>

      {m.b ? (
        <div className="hw-hero__arena">
          {renderSide('a')}
          <div className="hw-hero__center">
            <span className="hw-vs" aria-hidden="true">VS</span>
            <Momentum m={m} compact />
          </div>
          {renderSide('b')}
        </div>
      ) : (
        <div className="hw-hero__arena">
          {renderPick('a')}
          <div className="hw-hero__center" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <CreatorAvatar c={m.a} size={112} ring="platform" glow />
            <CreatorName c={m.a} align="center" />
            <span className="hw-hero__metric">
              {nowA !== null && <><b className="ax-num">{compact(nowA)}</b> now · </>}line <b className="ax-num">{compact(m.threshold ?? 0)}</b>
            </span>
          </div>
          {renderPick('b')}
        </div>
      )}

      <div className="hw-hero__odds">
        <OddsBar m={m} height={14} variant="hype" showLabels={false} />
      </div>

      <div className="hw-hero__foot">
        <BigCountdown m={m} now={now} />
        <div className="hw-hero__race">
          <span className="hw-hero__race-label">Live race · {m.metric.toLowerCase()}</span>
          <RaceSpark m={m} height={56} />
        </div>
        <div className="hw-hero__pot">
          <span className="hw-pot__label">Pot</span>
          <span className="hw-hero__pot-value ax-num">{usd(m.volume, 0)}</span>
          <span className="hw-hero__pot-meta"><IconUsers size={13} /> <span className="ax-num">{m.traders}</span> fans in</span>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────── Live bet ticker ───────────────────────────── */

function BetTicker() {
  const [paused, setPaused] = useState(false);
  const events = useMemo(() => {
    const bets = MARKETS.filter((m) => m.status === 'live')
      .flatMap((m) => m.trades.slice(1, 4).map((t) => ({ t, m })))
      .sort((x, y) => y.t.t - x.t.t || x.t.id.localeCompare(y.t.id))
      // avoid the same wallet twice in a row
      .reduce<{ t: Market['trades'][number]; m: Market }[]>((acc, e) => {
        if (acc.length && acc[acc.length - 1].t.wallet === e.t.wallet) acc.splice(Math.max(0, acc.length - 1), 0, e);
        else acc.push(e);
        return acc;
      }, [])
      .slice(0, 16)
      .map(({ t, m }) => ({
        key: t.id,
        kind: 'bet' as const,
        wallet: t.wallet,
        who: m.b ? (t.side === 'a' ? m.a.displayName : m.b.displayName) : `${t.side === 'a' ? 'YES' : 'NO'} on ${m.a.displayName}`,
        color: m.b ? (t.side === 'a' ? m.a.color : m.b.color) : t.side === 'a' ? 'var(--ax-viz-emerald)' : 'var(--ax-viz-red)',
        usdc: t.usdc,
        x: multiplier(t.price),
      }));
    const wins = RECENT_WINS.map((w) => {
      const m = MARKETS.find((mm) => mm.id === w.marketId);
      return { key: `w-${w.wallet}`, kind: 'win' as const, wallet: w.wallet, who: m?.title ?? w.marketId, color: 'var(--ax-warning-500)', usdc: w.payout, x: 0 };
    });
    // interleave wins every ~6 bets
    const out: (typeof bets[number] | typeof wins[number])[] = [];
    bets.forEach((b, i) => {
      out.push(b);
      if (i % 6 === 2 && wins[Math.floor(i / 6)]) out.push(wins[Math.floor(i / 6)]);
    });
    return out;
  }, []);

  const item = (e: (typeof events)[number], key: string) => (
    <li key={key} className={`hw-ticker__item${e.kind === 'win' ? ' hw-ticker__item--win' : ''}`}>
      {e.kind === 'win' ? <IconTrophy size={14} /> : <span className="hw-ticker__dot" style={{ background: e.color }} />}
      <span className="hw-ticker__wallet">{e.wallet}</span>
      {e.kind === 'win' ? (
        <>won <b className="ax-num">{usd(e.usdc)}</b> on <b>{e.who}</b></>
      ) : (
        <>backed <b style={{ color: e.color }}>{e.who}</b> <b className="ax-num">{usd(e.usdc)}</b> <span className="hw-ticker__x ax-num">@ {e.x.toFixed(2)}x</span></>
      )}
    </li>
  );

  return (
    <section className={`hw-ticker${paused ? ' is-paused' : ''}`} aria-label="Live bets">
      <span className="hw-ticker__tag"><span className="hw-live__dot" aria-hidden="true" /> Live bets</span>
      <div className="hw-ticker__viewport">
        <div className="hw-ticker__track">
          <ul className="hw-ticker__list">{events.map((e) => item(e, e.key))}</ul>
          <ul className="hw-ticker__list" aria-hidden="true">{events.map((e) => item(e, `d-${e.key}`))}</ul>
        </div>
      </div>
      <button type="button" className="hw-ticker__pause" onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? 'Resume ticker' : 'Pause ticker'}>
        {paused ? (
          <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true"><path d="M7 4v16l13 -8z" fill="currentColor" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden="true"><path d="M6 4h4v16h-4zM14 4h4v16h-4z" fill="currentColor" /></svg>
        )}
      </button>
    </section>
  );
}

/* ───────────────────────────── Top creators ───────────────────────────── */

function TopCreators() {
  const rows = useMemo(() => {
    return Object.values(CREATORS)
      .map((c) => {
        const ms = MARKETS.filter((m) => m.a.handle === c.handle || m.b?.handle === c.handle);
        const hype = ms.reduce((s, m) => s + m.volume, 0);
        const wins = ms.filter((m) => m.status === 'settled' && ((m.winner === 'a' && m.a.handle === c.handle) || (m.winner === 'b' && m.b?.handle === c.handle))).length;
        const liveN = ms.filter((m) => m.status === 'live').length;
        return { c, hype, wins, battles: ms.length, liveN };
      })
      .filter((r) => r.hype > 0)
      .sort((a, b) => b.hype - a.hype)
      .slice(0, 5);
  }, []);
  const max = rows[0]?.hype || 1;
  return (
    <section className="ax-card ax-col--6 hw-board" aria-labelledby="hw-creators">
      <div className="ax-card__header">
        <div className="ax-card__titles">
          <span className="ax-card__eyebrow">By money on the line</span>
          <h2 className="ax-card__title" id="hw-creators">Creator power ranking</h2>
        </div>
        <span className="hw-chip"><IconTrophy size={14} /> Fictional demo roster</span>
      </div>
      <div className="ax-card__body" style={{ paddingTop: 0 }}>
        <ol className="ax-ranklist hw-ranklist">
          {rows.map((r, i) => (
            <li key={r.c.handle} className="ax-ranklist__item">
              <span className={`ax-ranklist__rank hw-rank hw-rank--${i + 1}`}>{i + 1}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--ax-space-3)', minWidth: 0 }}>
                <CreatorAvatar c={r.c} size={36} ring="platform" glow={r.liveN > 0} />
                <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <CreatorName c={r.c} />
                </span>
                {r.liveN > 0 && <span className="hw-live hw-live--sm"><span className="hw-live__dot" aria-hidden="true" />{r.liveN} live</span>}
              </span>
              <span className="ax-ranklist__value">
                {usd(r.hype, 0)}
                <span className="ax-ranklist__meta" style={{ textAlign: 'end' }}>{r.battles} battle{r.battles === 1 ? '' : 's'}{r.wins ? ` · ${r.wins}W` : ''}</span>
              </span>
              <span className="ax-ranklist__bar hw-bar" style={{ '--hw-c': r.c.color } as CSSProperties}><i style={{ width: `${(r.hype / max) * 100}%` }} /></span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Deterministic gradient blob for a wallet (no real identity, just a visual hash). */
function WalletAvatar({ wallet }: { wallet: string }) {
  let h = 0;
  for (let i = 0; i < wallet.length; i++) h = (h * 31 + wallet.charCodeAt(i)) >>> 0;
  const h1 = h % 360;
  const h2 = (h1 + 70 + (h % 90)) % 360;
  return (
    <span
      aria-hidden="true"
      className="hw-wallet"
      style={{ background: `conic-gradient(from ${h % 180}deg, hsl(${h1} 85% 60%), hsl(${h2} 85% 55%), hsl(${h1} 85% 60%))` }}
    />
  );
}

export default Battles;


/** Hero with the live on-chain price when the battle has a pm-AMM market. */
function LiveHero({ m, now }: { m: Market; now: number | null }) {
  const chain = useChainMarket(m, 20_000);
  return <FeaturedHero m={chain.market ?? m} now={now} />;
}

/** Keeps the arena filter in sync with ?filter= (the top nav "Live" link). */
function FilterFromUrl({ onFilter }: { onFilter: (f: Filter) => void }) {
  const sp = useSearchParams();
  const f = sp?.get('filter');
  useEffect(() => {
    onFilter(f === 'live' || f === 'upcoming' || f === 'settled' ? f : 'all');
  }, [f, onFilter]);
  return null;
}
