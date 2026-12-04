'use client';
/* Hypewar — your positions: open bets with live value, settled bets with claim. */
import Link from 'next/link';
import { PageHead } from '../../components/shell/PageHead';
import { CreatorAvatar, StatusBadge } from '../../components/hypewar/Bits';
import { POSITIONS, marketById } from '../../hypewar/mock';
import { pct, priceOf, sideLabel, usd } from '../../hypewar/format';
import { IconCoins, IconTrophy, IconWallet } from '../../hypewar/icons';

export function Portfolio() {
  const rows = POSITIONS.map((p) => {
    const m = marketById(p.marketId)!;
    const settled = m.status === 'settled';
    const won = settled && m.winner === p.side;
    const value = settled ? (won ? p.shares : 0) : p.shares * priceOf(m, p.side);
    return { p, m, settled, won, value, pnl: value - p.cost };
  });
  const open = rows.filter((r) => !r.settled);
  const claimable = rows.filter((r) => r.won).reduce((s, r) => s + r.value, 0);
  const openValue = open.reduce((s, r) => s + r.value, 0);
  const pnl = rows.reduce((s, r) => s + r.pnl, 0);

  return (
    <>
      <PageHead
        title="My bets"
        subtitle="Open positions are valued at the current pm-AMM price. Winning shares pay 1 mUSDC each."
        actions={
          <button type="button" className="ax-btn ax-btn--primary" disabled={claimable <= 0}>
            <IconTrophy className="ax-btn__icon" />
            <span className="ax-btn__label">Claim {usd(claimable)}</span>
          </button>
        }
      />
      <div className="ax-dash-grid">
        <section className="ax-card ax-col--12" role="region" aria-label="Summary">
          <div className="ax-card__body">
            <div className="ax-statgroup">
              <div className="ax-statgroup__cell">
                <span className="ax-statgroup__icon"><IconWallet size={18} /></span>
                <span className="ax-statgroup__text"><span className="ax-statgroup__label">Open value</span><span className="ax-statgroup__value ax-num">{usd(openValue)}</span></span>
              </div>
              <div className="ax-statgroup__cell">
                <span className="ax-statgroup__icon ax-statgroup__icon--c2"><IconTrophy size={18} /></span>
                <span className="ax-statgroup__text"><span className="ax-statgroup__label">Claimable</span><span className="ax-statgroup__value ax-num">{usd(claimable)}</span></span>
              </div>
              <div className="ax-statgroup__cell">
                <span className="ax-statgroup__icon ax-statgroup__icon--c3"><IconCoins size={18} /></span>
                <span className="ax-statgroup__text"><span className="ax-statgroup__label">Profit / loss</span><span className="ax-statgroup__value ax-num" style={{ color: pnl >= 0 ? 'var(--ax-success-500)' : 'var(--ax-danger-500)' }}>{pnl >= 0 ? '+' : ''}{usd(pnl)}</span></span>
              </div>
            </div>
          </div>
        </section>

        <section className="ax-card ax-col--12" role="region" aria-label="Positions">
          <div className="ax-card__header"><div className="ax-card__titles"><h2 className="ax-card__title">Positions</h2></div></div>
          <div className="ax-table-wrap">
            <table className="ax-table ax-table--hover">
              <thead className="ax-table__head">
                <tr>
                  <th className="ax-table__th">Battle</th>
                  <th className="ax-table__th">Your side</th>
                  <th className="ax-table__th ax-table__th--num">Shares</th>
                  <th className="ax-table__th ax-table__th--num">Cost</th>
                  <th className="ax-table__th ax-table__th--num">Price now</th>
                  <th className="ax-table__th ax-table__th--num">Value</th>
                  <th className="ax-table__th ax-table__th--num">P/L</th>
                  <th className="ax-table__th">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ p, m, settled, won, value, pnl: rowPnl }) => (
                  <tr key={p.marketId + p.side} className="ax-table__row">
                    <td className="ax-table__td">
                      <Link href={`/battles/${m.id}`} className="ax-cluster" style={{ gap: 'var(--ax-space-2)', flexWrap: 'nowrap', color: 'var(--ax-text-strong)', fontWeight: 600 }}>
                        <CreatorAvatar c={p.side === 'a' ? m.a : (m.b ?? m.a)} size={28} />
                        <span className="ax-text-truncate">{m.title}</span>
                      </Link>
                    </td>
                    <td className="ax-table__td">{sideLabel(m, p.side)}</td>
                    <td className="ax-table__td ax-table__td--num ax-num">{p.shares.toFixed(2)}</td>
                    <td className="ax-table__td ax-table__td--num ax-num">{usd(p.cost)}</td>
                    <td className="ax-table__td ax-table__td--num ax-num">{settled ? (won ? '100%' : '0%') : pct(priceOf(m, p.side))}</td>
                    <td className="ax-table__td ax-table__td--num ax-num">{usd(value)}</td>
                    <td className="ax-table__td ax-table__td--num ax-num" style={{ color: rowPnl >= 0 ? 'var(--ax-success-500)' : 'var(--ax-danger-500)' }}>{rowPnl >= 0 ? '+' : ''}{usd(rowPnl)}</td>
                    <td className="ax-table__td">
                      {won ? <span className="ax-badge ax-badge--soft ax-badge--success ax-badge--pill">Won · claim</span> : settled ? <span className="ax-badge ax-badge--soft ax-badge--neutral ax-badge--pill">Lost</span> : <StatusBadge m={m} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

export default Portfolio;
