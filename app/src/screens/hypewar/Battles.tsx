'use client';
/*
 * Hypewar — home: the arena. Hype intro band (real on-chain numbers), a big featured
 * battle hero, rails (trending / ending soon / biggest pots), the Over / under section
 * (one creator vs a line), leaderboards and the filterable grid of head-to-head battles.
 */
import { Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { BattleCard } from '../../components/hypewar/BattleCard';
import { outcomeLabel, resultText, sideColor } from '../../components/hypewar/ArenaKit';
import { BigCountdown, CreatorAvatar, CreatorName, HotBadge, LiveDot, Momentum, OddsBar, RaceSpark, heatOf } from '../../components/hypewar/Bits';
import { compact, dayTime, multiplier, pct, musdc, scoreOf, isPeak, isBettingOpen, KIND_LABEL } from '../../hypewar/format';
import { useNow } from '../../hypewar/useNow';
import { useRealBattles, type InitialBattles } from '../../hypewar/realBattles';
import { useChainPrices } from '../../hypewar/useChainPrices';
import { useChainStats } from '../../hypewar/useChainStats';
import { explorerTx } from '../../hypewar/config';
import {
  IconArrowRight, IconBolt, IconCoins, IconEye, IconFlame, IconHourglass, IconRocket,
  IconShield, IconSwords, IconUsers,
} from '../../hypewar/icons';
import type { Market, Side } from '../../hypewar/types';

/** Hero button text when betting is closed. */
const DOWN = 'Can’t reach Hypewar right now — retrying…';
const ctaFor = (m: Market) => (m.status === 'upcoming' ? 'Preview battle' : m.status === 'settled' ? 'See result & evidence' : 'Watch settlement');

type Filter = 'all' | 'live' | 'upcoming' | 'settled';
type Rail = 'trending' | 'ending' | 'pots';
type Kind = 'all' | 'battle' | 'line' | 'golive' | 'group';
type Dur = 'any' | 'day' | 'week' | 'month';
type Sort = 'ending' | 'pot' | 'newest';
const PAGE = 12;
const DAY = 86_400_000;
/** Length bucket from the battle's own window: up to 36 h = a day, up to 10 days = a week, longer = a month. */
const durOf = (m: Market): Exclude<Dur, 'any'> => { const len = m.endTs - m.startTs; return len <= 1.5 * DAY ? 'day' : len <= 10 * DAY ? 'week' : 'month'; };
const isFinished = (m: Market) => ['settled', 'refunded', 'disputing', 'review'].includes(m.status);
/** A live battle with a clear favourite (80 %+): listed after the close ones, never the featured battle. */
const lopsided = (m: Market) => Number(m.status === 'live' && Math.min(m.priceA, 1 - m.priceA) < 0.2);

/** initial: the battles the server read for the first HTML (cards in the page source); polling takes over in the browser. */
export function Battles({ initial }: { initial?: InitialBattles | null } = {}) {
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('all');

  const [rail, setRail] = useState<Rail>('ending');
  const [kind, setKind] = useState<Kind>('all');
  const [dur, setDur] = useState<Dur>('any');
  const [sort, setSort] = useState<Sort>('ending');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);

  // Real Twitch battles only (API + pm-AMM) — no fictional data anywhere on the page.
  const realBattles = useRealBattles(30_000, initial);
  // A link to a section of this page (/#hw-how-title from the beta strip, /#arena from "Live") scrolls before the
  // battles load and push the section down: scroll to it again once they are in.
  useEffect(() => {
    if (!realBattles.loaded || !location.hash) return;
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* malformed (#%): use as is — never crash the page */ }
    document.getElementById(id)?.scrollIntoView();
  }, [realBattles.loaded]);
  const merged = realBattles;
  // Cards show the live on-chain odds (one batched API call), not the demo numbers.
  const ALL = useChainPrices(merged);

  // Hero: always a real battle when there is one (live → upcoming → the latest settled, with its evidence),
  // so a first visit never dead-ends.
  const real = ALL.filter((m) => m.real);
  // Picks close at 90% of a battle: a live battle in its last 10% can't be picked, so it never leads the page.
  const open = (m: Market) => m.status === 'live' && (now === null || isBettingOpen(m, now));
  const locked = (m: Market) => (m.status === 'live' && !open(m) ? 1 : 0);
  const featured =
    [...real].filter((m) => open(m) && m.b && isPeak(m) && !lopsided(m)).sort((a, b) => a.endTs - b.endTs)[0] ??
    [...real].filter((m) => open(m) && m.b && isPeak(m)).sort((a, b) => a.endTs - b.endTs)[0] ??
    real.find((m) => open(m) && m.b) ?? real.find(open) ?? real.find((m) => m.status === 'live') ??
    real.find((m) => m.status === 'upcoming') ?? real[0];
  const live = ALL.filter((m) => m.status === 'live');
  const realLive = real.filter((m) => m.status === 'live').length;
  const chainStats = useChainStats(); // counted from Solana, same as /stats

  const order: Record<Market['status'], number> = { live: 0, disputing: 1, review: 1, upcoming: 2, settled: 3, refunded: 4 };
  const byRelevance = (a: Market, b: Market) => order[a.status] - order[b.status] || locked(a) - locked(b) || lopsided(a) - lopsided(b) || a.endTs - b.endTs;
  // The arena lists every event — head-to-head and over/under — filtered by type, length, status and search.
  const needle = q.trim().toLowerCase();
  const base = useMemo(() => ALL.filter((m) =>
    (kind === 'all' || (kind === 'battle' ? Boolean(m.b) : kind === 'golive' ? m.kind === 'go_live' : kind === 'group' ? m.kind === 'group_leg' : !m.b && m.kind !== 'go_live' && m.kind !== 'group_leg')) &&
    (dur === 'any' || durOf(m) === dur) &&
    (!needle || [m.title, m.a.displayName, m.a.handle, m.b?.displayName ?? '', m.b?.handle ?? ''].some((x) => x.toLowerCase().includes(needle)))),
  [ALL, kind, dur, needle]);
  const list = useMemo(() => {
    const cmp = sort === 'pot' ? (a: Market, b: Market) => order[a.status] - order[b.status] || b.volume - a.volume || a.endTs - b.endTs
      : sort === 'newest' ? (a: Market, b: Market) => order[a.status] - order[b.status] || b.startTs - a.startTs
      : byRelevance;
    return base.filter((m) => (filter === 'all' ? true : filter === 'settled' ? isFinished(m) : m.status === filter))
      .sort(filter === 'settled' ? (a, b) => b.endTs - a.endTs : cmp);
  }, [base, filter, sort, now === null ? 0 : Math.floor(now / 60_000)]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShown(PAGE), [kind, dur, sort, needle, filter]);

  const rails: Record<Rail, Market[]> = useMemo(() => ({
    // Battles whose picks closed go last, then lopsided ones (one side 80 %+): an empty-looking 99/1 card shouldn't lead a rail.
    trending: [...live].sort((a, b) => locked(a) - locked(b) || lopsided(a) - lopsided(b) || heatOf(b) - heatOf(a) || b.traders - a.traders).slice(0, 10),
    ending: [...live].sort((a, b) => locked(a) - locked(b) || lopsided(a) - lopsided(b) || a.endTs - b.endTs).slice(0, 10),
    pots: ALL.filter((m) => m.volume > 0 && m.status === 'live').sort((a, b) => locked(a) - locked(b) || b.volume - a.volume).slice(0, 10),
  }), [live, ALL, now === null ? 0 : Math.floor(now / 60_000)]); // eslint-disable-line react-hooks/exhaustive-deps

  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: base.length },
    { id: 'live', label: 'Live', count: base.filter((m) => m.status === 'live').length },
    { id: 'upcoming', label: 'Upcoming', count: base.filter((m) => m.status === 'upcoming').length },
    { id: 'settled', label: 'Finished', count: base.filter(isFinished).length },
  ];
  const hasGoLive = ALL.some((m) => m.kind === 'go_live');
  const hasGroup = ALL.some((m) => m.kind === 'group_leg');
  const kinds = useMemo<[Kind, string][]>(() => [['all', 'All types'], ['battle', 'Head-to-head'], ['line', 'Over / under'],
    ...(hasGoLive ? [['golive', 'Go-live'] as [Kind, string]] : []), ...(hasGroup ? [['group', 'Top peak'] as [Kind, string]] : [])], [hasGoLive, hasGroup]);
  useEffect(() => { if (kind !== 'all' && !kinds.some(([k]) => k === kind)) setKind('all'); }, [kind, kinds]);
  const durs: [Dur, string][] = [['any', 'Any length'], ['day', '1 day'], ['week', '1 week'], ['month', '1 month']];
  const sorts: [Sort, string][] = [['ending', 'Ending soon'], ['pot', 'Biggest pot'], ['newest', 'Newest']];
  // Receipts: settled results first (newest), then what ends next.
  const receipts = [...real.filter((m) => m.status === 'settled').sort((a, b) => b.endTs - a.endTs), ...real.filter((m) => m.status !== 'settled').sort((a, b) => a.endTs - b.endTs)].slice(0, 6);

  return (
    <div className="hw-home">
      <Suspense fallback={null}><FilterFromUrl onFilter={setFilter} /></Suspense>
      {/* ── Intro band ── */}
      <header className="hw-intro">
        <div className="hw-intro__copy">
          <h1 className="hw-intro__title">
            Who will <span className="hw-gradtext">outhype</span> who?
          </h1>
          <p className="hw-intro__lede">Pick the streamer you think wins: more viewers tonight, or more followers this week.</p>
          <div className="hw-intro__actions">
            <a className="ax-btn ax-btn--primary hw-btn-pop" href="#arena">
              <IconSwords className="ax-btn__icon" />
              <span className="ax-btn__label">Enter the arena</span>
            </a>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--ax-space-2)" }}>
        <dl className="hw-intro__stats">
          <div className="hw-stat">
            <dt><IconFlame size={14} /> Real battles live</dt>
            <dd className="ax-num">{realBattles.loaded && !(realBattles.failed && real.length === 0) ? realLive : '—'}</dd>
          </div>
          <div className="hw-stat">
            <dt><IconCoins size={14} /> Picked on-chain</dt>
            <dd className="ax-num">{chainStats ? musdc(chainStats.volume, 0) : '—'}</dd>
          </div>
          <div className="hw-stat">
            <dt><IconUsers size={14} /> Wallets that picked</dt>
            <dd className="ax-num">{chainStats ? chainStats.wallets : '—'}</dd>
          </div>
        </dl>
          <Link href="/stats" className="hw-link" style={{ fontSize: "var(--ax-text-xs)", alignSelf: "flex-end" }}>Test mUSDC on devnet · counted from Solana <IconArrowRight size={12} /></Link>
        </div>
      </header>

      <div className="ax-dash-grid">
        {featured ? <FeaturedHero key={featured.id} m={featured} now={now} /> : (
          <section className="ax-card ax-col--8" aria-live="polite">
            <div className="ax-card__body"><p className="hw-meta" style={{ margin: 0 }}>{realBattles.failed ? DOWN : realBattles.loaded ? 'No battles right now — new ones start when the big streamers go live. Check back tonight.' : 'Loading live battles from Twitch and Solana…'}</p></div>
          </section>
        )}

        {/* ── Receipts: real battles and their on-chain proof ── */}
        <section className="ax-card ax-col--4 hw-board" aria-labelledby="hw-receipts">
          <div className="ax-card__header">
            <div className="ax-card__titles">
              <span className="ax-card__eyebrow">Real Twitch battles</span>
              <h2 className="ax-card__title" id="hw-receipts">On-chain receipts</h2>
            </div>
            <span className="hw-chip"><IconShield size={14} /> Verifiable</span>
          </div>
          <div className="ax-card__body" style={{ paddingTop: 0 }}>
            {real.length === 0 ? <p className="hw-meta">{realBattles.failed ? DOWN : realBattles.loaded ? 'No battles yet.' : 'Loading battles…'}</p> : (
              <ol className="ax-ranklist hw-ranklist">
                {receipts.map((m) => {
                  const resolved = m.evidence?.find((e) => e.label.startsWith('Resolved'));
                  return (
                    <li key={m.id} className="ax-ranklist__item">
                      <span style={{ minWidth: 0 }}>
                        <Link href={`/battles/${m.id}`} className="ax-ranklist__label ax-text-truncate" style={{ display: 'block' }}>{m.title}</Link>
                        <span className="ax-ranklist__meta">
                          {m.status === 'settled' && m.winner ? resultText(m, m.winner) : m.status === 'live' ? `Live · ends ${dayTime(m.endTs, now === null)}` : m.status === 'upcoming' ? 'Starts soon' : m.status === 'review' ? 'Ended · in review' : 'Ended · in dispute window'}
                        </span>
                      </span>
                      <span className="ax-ranklist__value">
                        {resolved?.memoSig ? <a href={explorerTx(resolved.memoSig)} target="_blank" rel="noreferrer" className="hw-link">tx</a> : <Link href={`/battles/${m.id}`} className="hw-link">view</Link>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
          <div className="hw-promo">
            <span className="hw-promo__icon" aria-hidden="true"><IconBolt size={18} /></span>
            <span className="hw-promo__text">
              <b>Don't trust, verify.</b> Every number comes straight from Twitch and is saved for anyone to see. The start and end are stamped on Solana, so they can't be changed later, and every payout is public.
            </span>
          </div>
          <div className="ax-card__footer hw-board__foot">
            <Link href="/stats" className="hw-link">All numbers <IconArrowRight size={14} /></Link>
          </div>
        </section>

        {/* ── Rails ── */}
        {live.length > 0 && (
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
        )}

        {/* ── All battles ── */}
        <section id="arena" className="ax-col--12 hw-arena" aria-labelledby="hw-arena-title">
          <div className="hw-section-head">
            <div>
              <h2 className="hw-section-title" id="hw-arena-title"><IconSwords size={20} /> All events</h2>
              <p style={{ margin: '4px 0 0', color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)' }}>Head-to-head battles and over / unders — today, this week and this month.</p>
            </div>
            <input type="search" className="ax-input hw-search" placeholder="Search a streamer…" aria-label="Search events by streamer" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="hw-filters" style={{ marginBottom: 'var(--ax-space-4)' }}>
            <div className="hw-seg" role="group" aria-label="Status">
              {tabs.map((t) => (
                <button key={t.id} type="button" className="hw-seg__btn" onClick={() => { setFilter(t.id); window.history.replaceState(null, '', t.id === 'all' ? '/#arena' : `/?filter=${t.id}#arena`); }} aria-pressed={filter === t.id}>
                  {t.id === 'live' && <span className="hw-live__dot" aria-hidden="true" />}
                  {t.label}
                  <span className="hw-seg__count ax-num">{t.count}</span>
                </button>
              ))}
            </div>
            <div className="hw-seg" role="group" aria-label="Type">
              {kinds.map(([id, label]) => <button key={id} type="button" className="hw-seg__btn" aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}
            </div>
            <div className="hw-seg" role="group" aria-label="Length">
              {durs.map(([id, label]) => <button key={id} type="button" className="hw-seg__btn" aria-pressed={dur === id} onClick={() => setDur(id)}>{label}</button>)}
            </div>
            {filter !== 'settled' && (
              <div className="hw-seg" role="group" aria-label="Sort">
                {sorts.map(([id, label]) => <button key={id} type="button" className="hw-seg__btn" aria-pressed={sort === id} onClick={() => setSort(id)}>{label}</button>)}
              </div>
            )}
          </div>
          <div className="hw-grid">
            {list.slice(0, shown).map((m) => <BattleCard key={m.id} m={m} now={now} />)}
            {list.length === 0 && (
              <div className="hw-empty">
                <IconSwords size={28} />
                <p>{realBattles.failed && ALL.length === 0 ? DOWN : realBattles.loaded ? 'Nothing matches — try another filter or clear the search.' : 'Loading events…'}</p>
              </div>
            )}
          </div>
          {list.length > shown && (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 'var(--ax-space-4)' }}>
              <button type="button" className="ax-btn ax-btn--secondary" onClick={() => setShown((n) => n + PAGE)}>
                <span className="ax-btn__label">Show more ({list.length - shown} left)</span>
              </button>
            </div>
          )}
        </section>


        {/* ── How it works ── */}
        <section className="ax-card ax-col--12 hw-how" aria-labelledby="hw-how-title">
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
                <span><b>Pick a fight.</b> Peak viewers tonight, or followers gained this week — head-to-head or against a line.</span>
              </li>
              <li>
                <span className="hw-steps__n">2</span>
                <span><b>Pick a side.</b> Use free test tokens (no cash value, they can’t be bought or cashed out). The odds move with every pick, so early fans get the best payout.</span>
              </li>
              <li>
                <span className="hw-steps__n">3</span>
                <span><b>Collect your winnings.</b> The result comes straight from Twitch, and every reading is public, so anyone can check it before winners are paid.</span>
              </li>
            </ol>
            <Link href="/battles/tw-2" className="hw-link"><IconShield size={14} /> See a settled battle and its proof <IconArrowRight size={14} /></Link>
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
  // Live but in its last 10%: picks are closed, so the buttons say so instead of inviting a pick.
  const canPick = m.status === 'live' && (now === null || isBettingOpen(m, now));
  const cta = canPick ? null : m.status === 'live' ? 'Picks closed · watch the finish' : ctaFor(m);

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
        {!m.picksClosed && <span className="hw-hero__pays">pays <b className="ax-num">{multiplier(p).toFixed(2)}x</b></span>}
        <Link href={`/battles/${m.id}?side=${side}`} className="hw-pick hw-btn-pop" aria-label={canPick ? `Pick ${c.displayName}` : `${cta}: ${m.question}`}>
          <IconBolt size={16} />
          <span className="ax-text-truncate">{canPick ? <>Pick{' '}<span className="hw-pick__name">{c.displayName}</span></> : cta}</span>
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
        {!m.picksClosed && <span className="hw-hero__pays">pays <b className="ax-num">{multiplier(p).toFixed(2)}x</b></span>}
        <Link href={`/battles/${m.id}?side=${side}`} className="hw-pick hw-btn-pop" aria-label={canPick ? `Pick ${label}` : `${cta}: ${m.question}`}>
          <IconBolt size={16} />
          <span className="ax-text-truncate">{canPick ? <>Pick{' '}<span className="hw-pick__name">{outcomeLabel(m, side, true)}</span></> : cta}</span>
        </Link>
      </div>
    );
  };
  const nowA = scoreOf(m, 'a');
  const isLive = m.status === 'live';

  return (
    <section className="hw-hero ax-col--8" style={style} aria-labelledby="hw-hero-title">
      <div className="hw-hero__bg" aria-hidden="true"><i /></div>
      <div className="hw-hero__top">
        <span className="ax-cluster" style={{ gap: 'var(--ax-space-2)' }}>
          {isLive ? <LiveDot label="Live now" /> : <span className="hw-chip hw-chip--glass">{m.status === 'upcoming' ? 'Starts soon' : m.winner ? `Settled · ${resultText(m, m.winner)}` : 'Settling'}</span>}
          <span className="hw-chip hw-chip--glass"><IconFlame size={14} /> {m.b ? 'Featured battle' : `Featured ${KIND_LABEL[m.kind].toLowerCase()}`}</span>
          <HotBadge m={m} />
        </span>
        {watching > 0 && <span className="hw-chip hw-chip--glass"><IconEye size={14} /><span className="ax-num">{compact(watching)}</span> watching</span>}
      </div>

      <h2 className="hw-hero__title" id="hw-hero-title"><Link href={`/battles/${m.id}`} className="hw-hero__open">{m.question}</Link></h2>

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
              {m.kind === 'group_leg' ? <>Highest peak of {m.group?.names.length}?</> : m.kind === 'go_live' ? (m.liveSince ? <>{m.status === 'live' ? 'Went live' : 'Went live before the deadline'}</> : <>Offline · goes live?</>) : <>{nowA !== null && <><b className="ax-num">{compact(nowA)}</b> now · </>}line <b className="ax-num">{compact(m.threshold ?? 0)}</b></>}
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
          <span className="hw-hero__pot-value ax-num">{musdc(m.volume, 0)}</span>
          <span className="hw-hero__pot-meta"><IconUsers size={13} /> <span className="ax-num">{m.traders}</span> fans in</span>
        </div>
      </div>
    </section>
  );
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
