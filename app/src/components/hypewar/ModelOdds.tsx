'use client';
/*
 * "Model odds vs Crowd odds": the time-aware fair probability from live data
 * (computed by the API, see src/hypewar/model.ts) next to the pm-AMM price the crowd is paying.
 */
import type { CSSProperties } from 'react';
import type { Market } from '../../hypewar/types';
import { pct } from '../../hypewar/format';
import { outcomeLabel, sideColor } from './ArenaKit';
import { IconInfo } from '../../hypewar/icons';

/** Model probability for side A (Over for an over/under) from the API, or null when there's none. */
function modelOdds(m: Market): number | null {
  const ou = m.kind === 'over_under' && m.threshold !== undefined;
  if ((!m.b && !ou && m.kind !== 'go_live' && m.kind !== 'group_leg') || m.status !== 'live' || m.picksClosed) return null;
  return m.model?.p ?? null;
}

export function ModelOdds({ m }: { m: Market }) {
  const model = modelOdds(m);
  if (model === null) return null;
  const crowd = m.priceA;
  const edge = model - crowd; // >0: model likes A more than the crowd does
  const fav: 'a' | 'b' = edge > 0 ? 'a' : 'b';
  const big = Math.abs(edge) >= 0.08;
  const noPicks = m.picksKnown && m.traders === 0; // the market still shows the odds it opened at
  const row = (label: string, p: number, tone: string) => (
    <div style={{ display: 'grid', gridTemplateColumns: '88px 1fr 48px', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)', fontWeight: 600 }}>{label}</span>
      <span aria-hidden="true" style={{ height: 8, borderRadius: 999, background: 'var(--ax-surface-subtle)', overflow: 'hidden', display: 'flex' }}>
        <span style={{ width: `${p * 100}%`, background: sideColor(m, 'a') }} />
        <span style={{ flex: 1, background: sideColor(m, 'b'), opacity: 0.85 }} />
      </span>
      <b className="ax-num" style={{ fontFamily: 'var(--ax-font-mono)', textAlign: 'end', color: tone }}>{pct(p)}</b>
    </div>
  );
  return (
    <section className="ax-card" role="region" aria-label="Model odds versus crowd odds" style={{ margin: 0 } as CSSProperties}>
      <div className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)' }}>
        <div className="ax-cluster" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 700, color: 'var(--ax-text-strong)' }}>Model vs crowd</span>
          <span className="ax-badge ax-badge--soft ax-badge--neutral ax-badge--pill" title="Win chance for the left side">{outcomeLabel(m, 'a')}</span>
        </div>
        {row(m.b ? 'Model' : m.kind === 'go_live' ? 'Model · chance they go live' : m.kind === 'group_leg' ? 'Model · chance of the top peak' : 'Model · chance of Over', model, 'var(--ax-text-strong)')}
        {row(noPicks ? (m.houseRepriced ? 'Market' : 'Opening odds') : 'Crowd', crowd, 'var(--ax-text-muted)')}
        <p style={{ margin: 0, fontSize: 'var(--ax-text-sm)', color: big ? 'var(--ax-text-strong)' : 'var(--ax-text-muted)' }}>
          {noPicks
            ? m.creator
              ? <>Nobody has picked yet, so the market shows the odds its creator opened it at. The house doesn’t move a creator’s odds: picks do.</>
              : m.houseRepriced
              ? <>Nobody has picked yet. The house keeps the market within a few points of the model, so the odds follow the live numbers.</>
              : <>Nobody has picked yet, so the market still shows the odds it opened at. The house moves them to the model once they drift a few points away.</>
            : big
            ? <>The model rates <b>{outcomeLabel(m, fav)}</b> {Math.round(Math.abs(edge) * 100)} points higher than the crowd.</>
            : <>Crowd and model agree within {Math.max(1, Math.round(Math.abs(edge) * 100))} points.</>}
        </p>
        <p style={{ margin: 0, display: 'flex', gap: 6, fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>
          <IconInfo size={14} style={{ flex: 'none', marginTop: 1 }} />
          {m.b || !/peak|viewers/i.test(m.metric)
            ? m.kind === 'group_leg' ? <>Model = the calibrated head-to-head odds against each other creator, combined (P ∝ ∏ p(beats j), normalised). Not advice — just maths.</> : m.kind === 'go_live' ? <>Model = chance a channel that streams about once a day starts within the time left (1 − e^(−t/16 h)); 100% once live. A stated assumption, not fitted yet. Not advice.</> : <>Model = current lead{m.b ? '' : ' over the line'}, how much it usually moves, and time left (P = Φ(lead ÷ σ√t)). Not advice — just maths.</>
            : <>Model = chance the peak <b>crosses the line</b> before the end, even if it is below it now: how far it is from the line, how much the count usually moves, and time left. Once crossed, Over is certain. Not advice — just maths.</>}
        </p>
      </div>
    </section>
  );
}

/** A community battle: who created it and what they backed it with. Shown whatever the battle's state. */
export function CreatorNote({ m }: { m: Market }) {
  if (!m.creator) return null;
  const w = m.creator.wallet;
  return (
    <p className="ax-card" style={{ margin: 0, padding: 'var(--ax-space-3) var(--ax-space-4)', fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)' }}>
      <b style={{ color: 'var(--ax-text-strong)' }}>Community battle.</b> Created by <span className="ax-num" title={w}>{w.slice(0, 4)}…{w.slice(-4)}</span>, who backed the pool with {m.creator.pool.toLocaleString('en-US')} mUSDC. Hypewar settles it from Twitch data.
    </p>
  );
}
