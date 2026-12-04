'use client';
/* Hypewar — home: featured live battle, stats, filterable grid of markets. */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { PageHead } from '../../components/shell/PageHead';
import { BattleCard } from '../../components/hypewar/BattleCard';
import { Countdown, CreatorAvatar, OddsBar } from '../../components/hypewar/Bits';
import { MARKETS } from '../../hypewar/mock';
import { usd } from '../../hypewar/format';
import { useNow } from '../../hypewar/useNow';
import { IconBolt, IconCoins, IconFlame, IconPlus, IconUsers } from '../../hypewar/icons';
import type { Market, Platform } from '../../hypewar/types';

type Filter = 'all' | 'live' | 'upcoming' | 'settled';

export function Battles() {
  const now = useNow();
  const [filter, setFilter] = useState<Filter>('all');
  const [platform, setPlatform] = useState<'all' | Platform>('all');

  const featured = MARKETS.find((m) => m.status === 'live' && m.kind === 'live_battle') ?? MARKETS[0];
  const live = MARKETS.filter((m) => m.status === 'live');
  const totalVolume = MARKETS.reduce((s, m) => s + m.volume, 0);
  const totalTraders = MARKETS.reduce((s, m) => s + m.traders, 0);

  const list = useMemo(() => {
    const order: Record<Market['status'], number> = { live: 0, disputing: 1, upcoming: 2, settled: 3, refunded: 4 };
    return MARKETS.filter((m) => (filter === 'all' ? true : filter === 'settled' ? m.status === 'settled' || m.status === 'refunded' : m.status === filter))
      .filter((m) => platform === 'all' || m.platform === platform)
      .sort((a, b) => order[a.status] - order[b.status] || a.endTs - b.endTs);
  }, [filter, platform]);

  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: MARKETS.length },
    { id: 'live', label: 'Live', count: live.length },
    { id: 'upcoming', label: 'Upcoming', count: MARKETS.filter((m) => m.status === 'upcoming').length },
    { id: 'settled', label: 'Settled', count: MARKETS.filter((m) => m.status === 'settled').length },
  ];

  return (
    <>
      <PageHead
        title="Battles"
        subtitle="Bet on the creator economy. Who will outhype who?"
        actions={
          <Link className="ax-btn ax-btn--primary" href="/create">
            <IconPlus className="ax-btn__icon" />
            <span className="ax-btn__label">Start a battle</span>
          </Link>
        }
      />

      <div className="ax-dash-grid">
        {/* Featured live battle */}
        <section className="ax-card ax-welcome ax-col--8" role="region" aria-label="Featured battle">
          <div className="ax-welcome__body" style={{ alignItems: 'stretch' }}>
            <div className="ax-welcome__text" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)' }}>
              <p className="ax-welcome__eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <IconFlame size={14} /> Featured · live now
              </p>
              <h2 className="ax-welcome__title" style={{ display: 'flex', alignItems: 'center', gap: 'var(--ax-space-3)', flexWrap: 'wrap' }}>
                <CreatorAvatar c={featured.a} size={40} />
                {featured.title}
                {featured.b && <CreatorAvatar c={featured.b} size={40} />}
              </h2>
              <p className="ax-welcome__lede" style={{ margin: 0 }}>{featured.question}</p>
              <div style={{ maxWidth: 520 }}>
                <OddsBar m={featured} height={12} />
              </div>
              <div className="ax-welcome__actions">
                <Link href={`/battles/${featured.id}`} className="ax-btn ax-btn--primary ax-btn--sm">
                  <IconBolt className="ax-btn__icon" />
                  <span className="ax-btn__label">Pick a side</span>
                </Link>
                <Countdown m={featured} now={now} style={{ fontSize: 'var(--ax-text-sm)' }} />
              </div>
            </div>
          </div>
        </section>

        {/* Platform stats */}
        <section className="ax-card ax-col--4" role="region" aria-label="Hypewar stats">
          <div className="ax-card__header">
            <div className="ax-card__titles">
              <span className="ax-card__eyebrow">Devnet</span>
              <h2 className="ax-card__title">At a glance</h2>
            </div>
          </div>
          <div className="ax-card__body" style={{ paddingTop: 0 }}>
            <div className="ax-statgroup ax-statgroup--stack">
              <div className="ax-statgroup__cell">
                <span className="ax-statgroup__icon"><IconFlame size={18} /></span>
                <span className="ax-statgroup__text">
                  <span className="ax-statgroup__label">Live battles</span>
                  <span className="ax-statgroup__value ax-num">{live.length}</span>
                </span>
              </div>
              <div className="ax-statgroup__cell">
                <span className="ax-statgroup__icon ax-statgroup__icon--c2"><IconCoins size={18} /></span>
                <span className="ax-statgroup__text">
                  <span className="ax-statgroup__label">Volume</span>
                  <span className="ax-statgroup__value ax-num">{usd(totalVolume, 0)}</span>
                </span>
              </div>
              <div className="ax-statgroup__cell">
                <span className="ax-statgroup__icon ax-statgroup__icon--c3"><IconUsers size={18} /></span>
                <span className="ax-statgroup__text">
                  <span className="ax-statgroup__label">Traders</span>
                  <span className="ax-statgroup__value ax-num">{totalTraders.toLocaleString('en-US')}</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Filters */}
        <section className="ax-card ax-col--12" role="region" aria-label="Filters">
          <div className="ax-card__body" style={{ display: 'flex', alignItems: 'center', gap: 'var(--ax-space-3)', flexWrap: 'wrap' }}>
            <div className="ax-cluster" style={{ gap: 'var(--ax-space-1)' }}>
              {tabs.map((t) => (
                <button key={t.id} type="button" onClick={() => setFilter(t.id)} aria-pressed={filter === t.id} className={`ax-badge ax-badge--pill ${filter === t.id ? 'ax-badge--accent ax-badge--solid' : 'ax-badge--neutral ax-badge--soft'}`} style={{ cursor: 'pointer', border: 0 }}>
                  <span>{t.label}</span>
                  <span className="ax-num" style={{ marginInlineStart: 5, opacity: 0.85 }}>{t.count}</span>
                </button>
              ))}
            </div>
            <span style={{ flex: '1 1 auto' }} />
            <select className="ax-select ax-select--sm" value={platform} onChange={(e) => setPlatform(e.target.value as 'all' | Platform)} aria-label="Platform" style={{ width: 180, flex: 'none' }}>
              <option value="all">All platforms</option>
              <option value="twitch">Twitch</option>
              <option value="youtube">YouTube</option>
            </select>
          </div>
        </section>

        {/* Grid */}
        <div className="ax-col--12" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: 'var(--ax-space-5)' }}>
          {list.map((m) => <BattleCard key={m.id} m={m} now={now} />)}
          {list.length === 0 && (
            <p style={{ color: 'var(--ax-text-muted)' }}>No battles match these filters.</p>
          )}
        </div>
      </div>
    </>
  );
}

export default Battles;
