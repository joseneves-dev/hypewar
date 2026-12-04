'use client';
/* Hypewar — battle page: VS header, race chart, trade ticket, rules & evidence, activity. */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { PageHead } from '../../components/shell/PageHead';
import { ApexChart } from '../../components/charts/ApexChart';
import { Countdown, CreatorAvatar, CreatorName, KindBadge, NotAffiliated, OddsBar, PlatformBadge, StatusBadge } from '../../components/hypewar/Bits';
import { marketById } from '../../hypewar/mock';
import { SWAP_FEE, compact, estShares, multiplier, pct, priceOf, shortAddr, sideLabel, usd } from '../../hypewar/format';
import { useNow } from '../../hypewar/useNow';
import { IconCoins, IconExternal, IconFile, IconInfo, IconShield, IconTrophy, IconUsers, IconWallet } from '../../hypewar/icons';
import type { Market, Side } from '../../hypewar/types';

const explorer = (kind: 'address' | 'tx', id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;

export function BattleDetail({ id }: { id: string }) {
  const m = marketById(id);
  const now = useNow();
  if (!m) {
    return (
      <>
        <PageHead title="Battle not found" />
        <p>That battle doesn’t exist. <Link href="/">Back to battles</Link></p>
      </>
    );
  }
  return <Detail m={m} now={now} />;
}

function Detail({ m, now }: { m: Market; now: number | null }) {
  const last = m.series[m.series.length - 1];
  const first = m.series[0];
  const delta = (side: Side) => {
    if (!last || !first) return null;
    const v0 = side === 'a' ? first.a : (first.b ?? 0);
    const v1 = side === 'a' ? last.a : (last.b ?? 0);
    return { now: v1, change: v1 - v0 };
  };

  return (
    <>
      <PageHead
        title={m.title}
        subtitle={m.question}
        actions={
          <span className="ax-cluster" style={{ gap: 'var(--ax-space-1)', alignSelf: 'center' }}>
            <StatusBadge m={m} />
            <KindBadge m={m} />
            <PlatformBadge platform={m.platform} />
            {!m.affiliated && <NotAffiliated />}
          </span>
        }
      />

      <div className="ax-dash-grid">
        <div className="ax-col--8" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-5)', minWidth: 0 }}>
        {/* VS header */}
        <section className="ax-card" role="region" aria-label="Scoreboard" style={{ overflow: 'hidden', margin: 0 }}>
          <div
            className="ax-card__body"
            style={{
              display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-5)',
              background: `linear-gradient(110deg, color-mix(in oklab, ${m.a.color} 20%, transparent), transparent 50%, color-mix(in oklab, ${(m.b ?? m.a).color} 20%, transparent))`,
            }}
          >
            <div className="ax-cluster" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: 'var(--ax-text-xs)', textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--ax-text-subtle)' }}>{m.metric}</span>
              <Countdown m={m} now={now} style={{ fontSize: 'var(--ax-text-sm)' }} />
            </div>

            {m.b ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)', alignItems: 'center', gap: 'var(--ax-space-4)' }}>
                <Fighter m={m} side="a" d={delta('a')} winner={m.winner} />
                <span style={{ fontFamily: 'var(--ax-font-display)', fontWeight: 700, fontSize: 'var(--ax-text-2xl)', color: 'var(--ax-text-subtle)' }}>VS</span>
                <Fighter m={m} side="b" d={delta('b')} winner={m.winner} />
              </div>
            ) : (
              <div className="ax-cluster" style={{ gap: 'var(--ax-space-5)', flexWrap: 'wrap' }}>
                <CreatorAvatar c={m.a} size={72} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <CreatorName c={m.a} />
                  <span className="ax-num" style={{ fontFamily: 'var(--ax-font-display)', fontSize: 'var(--ax-text-3xl)', fontWeight: 700, color: 'var(--ax-text-strong)' }}>
                    {last ? last.a.toLocaleString('en-US') : '—'}
                    <span style={{ fontSize: 'var(--ax-text-md)', color: 'var(--ax-text-subtle)', fontWeight: 500 }}> / {(m.threshold ?? 0).toLocaleString('en-US')} {m.metricUnit}</span>
                  </span>
                  {last && m.threshold && (
                    <div style={{ height: 8, width: 320, maxWidth: '100%', borderRadius: 'var(--ax-radius-pill)', background: 'var(--ax-surface-subtle)', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, (last.a / m.threshold) * 100)}%`, height: '100%', background: m.a.color }} />
                    </div>
                  )}
                </span>
              </div>
            )}

            {m.status !== 'settled' && <OddsBar m={m} height={14} />}
          </div>
        </section>

        {/* Race chart */}
        <section className="ax-card" role="region" aria-label="Race chart" style={{ margin: 0 }}>
          <div className="ax-card__header">
            <div className="ax-card__titles">
              <span className="ax-card__eyebrow">Live data · {m.platform === 'twitch' ? 'Twitch API' : 'YouTube Data API'}</span>
              <h2 className="ax-card__title">The race</h2>
            </div>
          </div>
          <div className="ax-card__body">
            {m.series.length ? (
              <ApexChart
                type="area"
                height={300}
                legend="top"
                ariaLabel={`${m.metric} over time`}
                series={[
                  { name: m.a.displayName, data: m.series.map((p) => [p.t, p.a]) },
                  ...(m.b ? [{ name: m.b.displayName, data: m.series.map((p) => [p.t, p.b ?? 0]) }] : []),
                ]}
                apex={{
                  colors: m.b ? [m.a.color, m.b.color] : [m.a.color],
                  xaxis: { type: 'datetime', tickAmount: 6, labels: { datetimeUTC: false, hideOverlappingLabels: true, rotate: 0 } },
                  yaxis: { labels: { formatter: (v: number) => compact(v) } },
                  stroke: { width: 2.5, curve: 'smooth' },
                  fill: { type: 'gradient', gradient: { opacityFrom: 0.28, opacityTo: 0.02 } },
                  ...(m.threshold ? { annotations: { yaxis: [{ y: m.threshold, borderColor: 'var(--ax-warning-500)', strokeDashArray: 4, label: { text: `Line ${compact(m.threshold)}` } }] } } : {}),
                }}
              />
            ) : (
              <p style={{ color: 'var(--ax-text-muted)', margin: 0 }}>The race starts when the battle opens. Snapshots are taken every minute for live battles and every hour for others.</p>
            )}
          </div>
        </section>

        </div>

        <div className="ax-col--4" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-5)', minWidth: 0 }}>
        {/* Trade ticket */}
        <TradeTicket m={m} />

        {/* Rules & evidence */}
        <section className="ax-card" role="region" aria-label="Rules and evidence" style={{ margin: 0 }}>
          <div className="ax-card__header">
            <div className="ax-card__titles">
              <span className="ax-card__eyebrow">How it settles</span>
              <h2 className="ax-card__title">Rules & evidence</h2>
            </div>
          </div>
          <div className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)', fontSize: 'var(--ax-text-sm)' }}>
            <Row k="Metric" v={m.metric} />
            <Row k="Window" v={`${fmtDate(m.startTs)} → ${fmtDate(m.endTs)}`} />
            <Row k="Source" v={m.platform === 'twitch' ? 'Twitch Helix API (official)' : 'YouTube Data API v3 (official)'} />
            <Row k="Tie / missing data" v="Refund both sides" />
            <Row k="Dispute window" v="1 hour after the end snapshot" />
            {m.marketPda && (
              <Row k="pm-AMM market" v={<a href={explorer('address', m.marketPda)} target="_blank" rel="noreferrer" className="ax-cluster" style={{ gap: 4 }}>{shortAddr(m.marketPda)} <IconExternal size={13} /></a>} />
            )}
            <div className="ax-divider" />
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--ax-text-strong)' }}><IconShield size={16} /> On-chain evidence</span>
            {m.evidence?.length ? (
              m.evidence.map((e) => (
                <div key={e.sha256} className="ax-cluster" style={{ justifyContent: 'space-between', gap: 'var(--ax-space-2)' }}>
                  <span className="ax-cluster" style={{ gap: 6 }}><IconFile size={14} />{e.label}</span>
                  <span className="ax-num" style={{ fontFamily: 'var(--ax-font-mono)', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>sha256 {e.sha256}</span>
                </div>
              ))
            ) : (
              <span style={{ color: 'var(--ax-text-muted)' }}>Snapshots are hashed and posted on Solana (Memo) at start and end.</span>
            )}
          </div>
        </section>

        </div>

        {/* Activity */}
        <section className="ax-card ax-col--12" role="region" aria-label="Recent trades">
          <div className="ax-card__header">
            <div className="ax-card__titles">
              <span className="ax-card__eyebrow">{m.traders} traders · {usd(m.volume, 0)} volume</span>
              <h2 className="ax-card__title">Activity</h2>
            </div>
          </div>
          <div className="ax-table-wrap">
            <table className="ax-table ax-table--hover">
              <thead className="ax-table__head">
                <tr>
                  <th className="ax-table__th">Trader</th>
                  <th className="ax-table__th">Side</th>
                  <th className="ax-table__th ax-table__th--num">Amount</th>
                  <th className="ax-table__th ax-table__th--num">Price</th>
                  <th className="ax-table__th ax-table__th--num">When</th>
                </tr>
              </thead>
              <tbody>
                {m.trades.map((t) => (
                  <tr key={t.id} className="ax-table__row">
                    <td className="ax-table__td ax-num" style={{ fontFamily: 'var(--ax-font-mono)' }}>{t.wallet}</td>
                    <td className="ax-table__td">
                      <span className="ax-cluster" style={{ gap: 6 }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: t.side === 'a' ? m.a.color : (m.b?.color ?? 'var(--ax-danger-500)') }} />
                        {sideLabel(m, t.side)}
                      </span>
                    </td>
                    <td className="ax-table__td ax-table__td--num ax-num">{usd(t.usdc)}</td>
                    <td className="ax-table__td ax-table__td--num ax-num">{pct(t.price)}</td>
                    <td className="ax-table__td ax-table__td--num" style={{ color: 'var(--ax-text-muted)' }}>{now === null ? '—' : ago(now - t.t)}</td>
                  </tr>
                ))}
                {m.trades.length === 0 && (
                  <tr><td className="ax-table__td" colSpan={5} style={{ color: 'var(--ax-text-muted)' }}>No trades yet — be the first.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function Fighter({ m, side, d, winner }: { m: Market; side: Side; d: { now: number; change: number } | null; winner?: Side }) {
  const c = side === 'a' ? m.a : m.b!;
  const lost = winner !== undefined && winner !== side;
  return (
    <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--ax-space-2)', minWidth: 0, opacity: lost ? 0.5 : 1, textAlign: 'center' }}>
      <span style={{ position: 'relative' }}>
        <CreatorAvatar c={c} size={72} />
        {winner === side && <IconTrophy size={22} style={{ position: 'absolute', top: -10, insetInlineEnd: -10, color: 'var(--ax-warning-500)' }} />}
      </span>
      <CreatorName c={c} align="center" />
      <span className="ax-num" style={{ fontFamily: 'var(--ax-font-display)', fontSize: 'var(--ax-text-3xl)', fontWeight: 700, color: 'var(--ax-text-strong)', lineHeight: 1 }}>
        {d ? compact(d.now) : '—'}
      </span>
      {d && (
        <span className="ax-num" style={{ fontSize: 'var(--ax-text-xs)', color: d.change >= 0 ? 'var(--ax-success-500)' : 'var(--ax-danger-500)' }}>
          {d.change >= 0 ? '+' : ''}{compact(d.change)} {m.metricUnit}
        </span>
      )}
    </span>
  );
}

function TradeTicket({ m }: { m: Market }) {
  const [side, setSide] = useState<Side>('a');
  const [amount, setAmount] = useState('10');
  const usdc = Math.max(0, Number(amount) || 0);
  const price = priceOf(m, side);
  const shares = useMemo(() => estShares(usdc, price), [usdc, price]);
  const fee = usdc * SWAP_FEE;
  const closed = m.status !== 'live';
  const color = side === 'a' ? m.a.color : (m.b?.color ?? 'var(--ax-danger-500)');

  return (
    <section className="ax-card" role="region" aria-label="Place a bet" style={{ margin: 0 }}>
      <div className="ax-card__header">
        <div className="ax-card__titles">
          <span className="ax-card__eyebrow">pm-AMM · devnet mUSDC</span>
          <h2 className="ax-card__title">Pick a side</h2>
        </div>
      </div>
      <form className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-4)' }} onSubmit={(e) => e.preventDefault()}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--ax-space-2)' }}>
          {(['a', 'b'] as Side[]).map((s) => {
            const p = priceOf(m, s);
            const on = side === s;
            const col = s === 'a' ? m.a.color : (m.b?.color ?? 'var(--ax-danger-500)');
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => setSide(s)}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, padding: 'var(--ax-space-3)', cursor: 'pointer', textAlign: 'start',
                  borderRadius: 'var(--ax-radius-md)', border: `1.5px solid ${on ? col : 'var(--ax-border)'}`,
                  background: on ? `color-mix(in oklab, ${col} 14%, var(--ax-surface-solid))` : 'var(--ax-surface-subtle)', color: 'var(--ax-text-strong)',
                }}
              >
                <span className="ax-text-truncate" style={{ fontWeight: 600, maxWidth: '100%' }}>{sideLabel(m, s)}</span>
                <span className="ax-num" style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>{pct(p)} · {multiplier(p).toFixed(2)}x</span>
              </button>
            );
          })}
        </div>

        <div className="ax-field">
          <label className="ax-label" htmlFor="hw-amount">Amount (mUSDC)</label>
          <input id="hw-amount" className="ax-input ax-input--lg ax-num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
          <div className="ax-cluster" style={{ gap: 'var(--ax-space-1)', marginTop: 'var(--ax-space-2)' }}>
            {[5, 10, 25, 50].map((v) => (
              <button key={v} type="button" className="ax-btn ax-btn--secondary ax-btn--sm ax-btn--pill" onClick={() => setAmount(String(v))}>${v}</button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-2)', padding: 'var(--ax-space-4)', borderRadius: 'var(--ax-radius-md)', background: 'var(--ax-surface-subtle)', fontSize: 'var(--ax-text-sm)' }}>
          <Row k="Price" v={<span className="ax-num">{pct(price)}</span>} />
          <Row k="Fee (2%)" v={<span className="ax-num">{usd(fee)}</span>} />
          <Row k="Shares (est.)" v={<span className="ax-num">{shares.toFixed(2)}</span>} />
          <div className="ax-divider" style={{ marginBlock: 'var(--ax-space-1)' }} />
          <div className="ax-cluster" style={{ justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--ax-text-strong)', fontWeight: 600 }}>If {sideLabel(m, side)} wins</span>
            <b className="ax-num" style={{ fontFamily: 'var(--ax-font-mono)', color: 'var(--ax-success-500)', fontSize: 'var(--ax-text-md)' }}>{usd(shares)}</b>
          </div>
        </div>

        <button type="submit" disabled={closed || usdc <= 0} className="ax-btn ax-btn--primary ax-btn--block" style={{ background: closed ? undefined : color, borderColor: closed ? undefined : color }}>
          <IconWallet className="ax-btn__icon" />
          <span className="ax-btn__label">{closed ? (m.status === 'upcoming' ? 'Opens soon' : 'Market closed') : `Bet ${usd(usdc, 0)} on ${sideLabel(m, side)}`}</span>
        </button>
        <p style={{ margin: 0, display: 'flex', gap: 6, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>
          <IconInfo size={14} style={{ flex: 'none', marginTop: 1 }} />
          Each winning share pays 1 mUSDC. Price moves as people bet (pm-AMM). Devnet test tokens only.
        </p>
        <div className="ax-cluster" style={{ gap: 'var(--ax-space-3)', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }}>
          <span className="ax-cluster" style={{ gap: 4 }}><IconCoins size={14} />{usd(m.liquidity, 0)} liquidity</span>
          <span className="ax-cluster" style={{ gap: 4 }}><IconUsers size={14} />{m.traders} traders</span>
        </div>
      </form>
    </section>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="ax-cluster" style={{ justifyContent: 'space-between', gap: 'var(--ax-space-3)', flexWrap: 'nowrap' }}>
      <span style={{ color: 'var(--ax-text-muted)', flex: 'none' }}>{k}</span>
      <span style={{ color: 'var(--ax-text)', textAlign: 'end', minWidth: 0 }}>{v}</span>
    </div>
  );
}

const fmtDate = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function ago(ms: number) {
  const m = Math.round(ms / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

export default BattleDetail;
