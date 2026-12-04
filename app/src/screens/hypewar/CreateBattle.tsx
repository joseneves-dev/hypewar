'use client';
/* Hypewar — start a battle (verified creators) with a live preview card. */
import { useMemo, useState } from 'react';
import { PageHead } from '../../components/shell/PageHead';
import { BattleCard } from '../../components/hypewar/BattleCard';
import { IconBolt, IconInfo } from '../../hypewar/icons';
import type { Creator, Market, MarketKind, Platform } from '../../hypewar/types';

const METRICS: Record<Platform, { id: string; label: string; unit: string }[]> = {
  twitch: [
    { id: 'peak_viewers', label: 'Peak live viewers', unit: 'viewers' },
    { id: 'follower_gain', label: 'Followers gained', unit: 'followers' },
  ],
  youtube: [
    { id: 'channel_views', label: 'Channel views gained', unit: 'views' },
    { id: 'video_views_48h', label: 'Next video views at 48h', unit: 'views' },
  ],
  instagram: [{ id: 'follower_gain', label: 'Followers gained', unit: 'followers' }],
  tiktok: [{ id: 'follower_gain', label: 'Followers gained', unit: 'followers' }],
};

const DURATIONS = [
  { h: 2, label: '2 hours (live)' },
  { h: 24, label: '24 hours' },
  { h: 72, label: '3 days' },
  { h: 168, label: '1 week' },
];

export function CreateBattle() {
  const [kind, setKind] = useState<MarketKind>('live_battle');
  const [platform, setPlatform] = useState<Platform>('twitch');
  const [metricId, setMetricId] = useState('peak_viewers');
  const [a, setA] = useState('novaplays');
  const [b, setB] = useState('kairo_live');
  const [threshold, setThreshold] = useState('20000');
  const [hours, setHours] = useState(2);
  const [seed, setSeed] = useState('100');

  const isBattle = kind === 'battle' || kind === 'live_battle';
  const metric = METRICS[platform].find((x) => x.id === metricId) ?? METRICS[platform][0];

  const preview: Market = useMemo(() => {
    const mk = (h: string, color: string): Creator => ({ handle: h || 'creator', displayName: h || 'Creator', platform, verified: true, followers: 0, color });
    const start = Date.now() + 10 * 60_000;
    const A = mk(a, 'var(--ax-viz-violet)');
    const B = mk(b, 'var(--ax-viz-cyan)');
    return {
      id: 'preview', kind, platform, metric: metric.label, metricUnit: metric.unit,
      title: isBattle ? `${A.displayName} vs ${B.displayName}` : `${A.displayName} over ${Number(threshold).toLocaleString('en-US')}?`,
      question: isBattle
        ? `Who gets more ${metric.label.toLowerCase()} on ${platform === 'twitch' ? 'Twitch' : 'YouTube'} in the next ${DURATIONS.find((d) => d.h === hours)?.label}?`
        : `Will ${A.displayName} reach more than ${Number(threshold).toLocaleString('en-US')} ${metric.unit}?`,
      a: A, b: isBattle ? B : undefined, threshold: isBattle ? undefined : Number(threshold),
      startTs: start, endTs: start + hours * 3_600_000, status: 'upcoming', priceA: 0.5,
      volume: 0, traders: 0, liquidity: Number(seed) || 0, series: [], trades: [], affiliated: true,
    };
  }, [a, b, kind, platform, metric, threshold, hours, seed, isBattle]);

  return (
    <>
      <PageHead title="Start a battle" subtitle="Verified creators can launch a market for their fans. It opens 10 minutes after creation." />
      <div className="ax-dash-grid">
        <section className="ax-card ax-col--7" role="region" aria-label="Battle settings">
          <form className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }} onSubmit={(e) => e.preventDefault()}>
            <div className="ax-field">
              <span className="ax-label">Type</span>
              <div className="ax-btn-group ax-btn-group--segmented" role="group" aria-label="Market type">
                {([['live_battle', 'Live battle'], ['battle', 'Battle'], ['over_under', 'Over / under']] as [MarketKind, string][]).map(([k, l]) => (
                  <button key={k} type="button" className={`ax-btn ax-btn--sm ${kind === k ? 'is-selected' : ''}`} aria-pressed={kind === k} onClick={() => { setKind(k); if (k === 'live_battle') { setPlatform('twitch'); setMetricId('peak_viewers'); setHours(2); } }}>{l}</button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--ax-space-3)' }}>
              <div className="ax-field">
                <label className="ax-label" htmlFor="cb-platform">Platform</label>
                <select id="cb-platform" className="ax-select" value={platform} disabled={kind === 'live_battle'} onChange={(e) => { const p = e.target.value as Platform; setPlatform(p); setMetricId(METRICS[p][0].id); }}>
                  <option value="twitch">Twitch</option>
                  <option value="youtube">YouTube</option>
                </select>
              </div>
              <div className="ax-field">
                <label className="ax-label" htmlFor="cb-metric">Metric</label>
                <select id="cb-metric" className="ax-select" value={metric.id} onChange={(e) => setMetricId(e.target.value)}>
                  {METRICS[platform].map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isBattle ? '1fr 1fr' : '1fr 1fr', gap: 'var(--ax-space-3)' }}>
              <div className="ax-field">
                <label className="ax-label" htmlFor="cb-a">{isBattle ? 'Creator A (you)' : 'Creator'}</label>
                <input id="cb-a" className="ax-input" value={a} onChange={(e) => setA(e.target.value.trim())} placeholder="channel handle" />
              </div>
              {isBattle ? (
                <div className="ax-field">
                  <label className="ax-label" htmlFor="cb-b">Opponent</label>
                  <input id="cb-b" className="ax-input" value={b} onChange={(e) => setB(e.target.value.trim())} placeholder="channel handle" />
                </div>
              ) : (
                <div className="ax-field">
                  <label className="ax-label" htmlFor="cb-th">Line</label>
                  <input id="cb-th" className="ax-input ax-num" inputMode="numeric" value={threshold} onChange={(e) => setThreshold(e.target.value.replace(/\D/g, ''))} />
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--ax-space-3)' }}>
              <div className="ax-field">
                <label className="ax-label" htmlFor="cb-dur">Duration</label>
                <select id="cb-dur" className="ax-select" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                  {DURATIONS.map((d) => <option key={d.h} value={d.h}>{d.label}</option>)}
                </select>
              </div>
              <div className="ax-field">
                <label className="ax-label" htmlFor="cb-seed">Starting liquidity (mUSDC)</label>
                <input id="cb-seed" className="ax-input ax-num" inputMode="numeric" value={seed} onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))} />
              </div>
            </div>

            <p className="ax-note" style={{ display: 'flex', gap: 8, margin: 0, fontSize: 'var(--ax-text-sm)' }}>
              <IconInfo size={16} style={{ flex: 'none', marginTop: 2 }} />
              {isBattle ? 'Your opponent must also be a verified creator before the battle opens. ' : ''}
              Creators and their linked wallets can’t bet on their own markets. As the market creator you earn half of the 2% trading fee.
            </p>

            <button type="submit" className="ax-btn ax-btn--primary">
              <IconBolt className="ax-btn__icon" />
              <span className="ax-btn__label">Create market on Solana</span>
            </button>
          </form>
        </section>

        <div className="ax-col--5" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)' }}>
          <span style={{ fontSize: 'var(--ax-text-xs)', textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--ax-text-subtle)' }}>Preview</span>
          <BattleCard m={preview} now={null} />
        </div>
      </div>
    </>
  );
}

export default CreateBattle;
