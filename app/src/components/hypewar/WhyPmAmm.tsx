'use client';
/*
 * "Why pm-AMM": effective liquidity over a battle — pm-AMM's L₀·√(T−t) vs a constant-liquidity AMM
 * (LMSR / constant product). Colours validated for dark mode + colour-blindness (dataviz validator).
 */
import { useState } from 'react';

const PM = '#e0528f';
const FLAT = '#4f8fe0';
const W = 640, H = 220, L = 44, R = 116, T = 16, B = 34;
const x = (t: number) => L + t * (W - L - R);
const y = (v: number) => T + (1 - v) * (H - T - B);
const pm = (t: number) => Math.sqrt(Math.max(0, 1 - t));
const pts = (f: (t: number) => number) => Array.from({ length: 101 }, (_, i) => `${x(i / 100).toFixed(1)},${y(f(i / 100)).toFixed(1)}`).join(' ');
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function WhyPmAmm({ lp }: { lp?: { deposited: number; returned: number; net: number; settledNet: number; battles?: number } }) {
  const [hover, setHover] = useState<number | null>(null);
  return (
    <section className="ax-card" aria-labelledby="hw-why" style={{ margin: 0 }}>
      <div className="ax-card__header"><div className="ax-card__titles">
        <span className="ax-card__eyebrow">The market maker</span>
        <h2 className="ax-card__title" id="hw-why">Why pm-AMM</h2>
      </div></div>
      <div className="ax-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--ax-space-3)' }}>
        <p style={{ margin: 0, color: 'var(--ax-text-muted)', fontSize: 'var(--ax-text-sm)' }}>
          A creator battle ends at a fixed time, and the public Twitch numbers make the result clearer every minute. A normal AMM keeps the
          same depth until the end, so late bettors who can already see the answer drain the pool. pm-AMM shrinks its liquidity with
          √(time left): deep early when nobody knows, thin late when the answer is visible.
        </p>
        <div style={{ display: 'flex', gap: 'var(--ax-space-4)', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-muted)' }} aria-hidden="true">
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke={PM} strokeWidth="2" /></svg>pm-AMM liquidity L₀·√(T−t)</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke={FLAT} strokeWidth="2" strokeDasharray="5 4" /></svg>Constant liquidity (LMSR / CPMM)</span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: 720 }} role="img" aria-label="Effective liquidity over the battle: pm-AMM falls from 100% at the start to 32% when betting closes at 90% and 0 at the end; a constant-liquidity AMM stays at 100%."
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const t = ((e.clientX - r.left) / r.width * W - L) / (W - L - R); setHover(t >= 0 && t <= 1 ? Math.round(t * 100) / 100 : null); }}>
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--ax-border-subtle)" strokeWidth="1" />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--ax-text-subtle)">{pct(v)}</text>
            </g>
          ))}
          {[0, 0.5, 1].map((t) => <text key={t} x={x(t)} y={H - 12} textAnchor="middle" fontSize="11" fill="var(--ax-text-subtle)">{t === 0 ? 'start' : t === 1 ? 'end' : '50%'}</text>)}
          <line x1={x(0.9)} x2={x(0.9)} y1={T} y2={H - B} stroke="var(--ax-text-subtle)" strokeWidth="1" strokeDasharray="3 3" />
          <text x={x(0.9) - 6} y={T + 26} textAnchor="end" fontSize="11" fill="var(--ax-text-muted)">betting closes (90%)</text>
          <polyline points={pts(() => 1)} fill="none" stroke={FLAT} strokeWidth="2" strokeDasharray="6 5" />
          <polyline points={pts(pm)} fill="none" stroke={PM} strokeWidth="2" strokeLinejoin="round" />
          <text x={W - R + 8} y={y(1) + 4} fontSize="11" fill="var(--ax-text-muted)">Constant</text>
          <text x={W - R + 8} y={y(pm(0.9)) + 4} fontSize="11" fill="var(--ax-text-muted)">pm-AMM {pct(pm(0.9))}</text>
          <circle cx={x(0.9)} cy={y(pm(0.9))} r="4" fill={PM} stroke="var(--ax-surface-1, #0A0C11)" strokeWidth="2" />
          {hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="var(--ax-text-muted)" strokeWidth="1" />
              <circle cx={x(hover)} cy={y(pm(hover))} r="4" fill={PM} stroke="#0A0C11" strokeWidth="2" />
              <rect x={Math.min(x(hover) + 8, W - R - 120)} y={y(1) + 8} width="150" height="40" rx="6" fill="#0A0C11" stroke="var(--ax-border-subtle)" />
              <text x={Math.min(x(hover) + 16, W - R - 112)} y={y(1) + 24} fontSize="11" fill="var(--ax-text-strong)">{pct(hover)} of the battle</text>
              <text x={Math.min(x(hover) + 16, W - R - 112)} y={y(1) + 40} fontSize="11" fill="var(--ax-text-muted)">pm-AMM {pct(pm(hover))} · constant 100%</text>
            </g>
          )}
        </svg>
        <ul style={{ margin: 0, paddingInlineStart: 18, fontSize: 'var(--ax-text-sm)', color: 'var(--ax-text-muted)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <li><b>Order book</b> — a niche 3-hour battle has no market makers; the book is empty.</li>
          <li><b>Parimutuel</b> — no price while the battle runs, so no live odds to react to.</li>
          <li><b>LMSR / constant product</b> — fixed depth to the end: late, informed bets take the pool.</li>
          <li><b>pm-AMM</b> — prices from the same Gaussian maths as our odds model (Φ(lead ÷ σ√t)), and liquidity that decays with √(time left).</li>
        </ul>
        {lp && (
          <p style={{ margin: 0, fontSize: 'var(--ax-text-sm)' }}>
            <b>Real numbers, from Solana:</b> on {lp.battles ?? 'the'} settled battles, the market maker put in{' '}
            {lp.deposited.toLocaleString('en-US')} test mUSDC and got back {lp.returned.toLocaleString('en-US')} (its share of the fees +
            the liquidity recovered after settlement): net{' '}
            <b className="ax-num">{lp.settledNet >= 0 ? '+' : ''}{lp.settledNet.toLocaleString('en-US')} mUSDC</b>. Money still in live
            battles isn’t counted until they settle.
          </p>
        )}
        <details>
          <summary style={{ cursor: 'pointer', fontSize: 'var(--ax-text-xs)', color: 'var(--ax-text-subtle)' }}>Table view</summary>
          <table style={{ fontSize: 'var(--ax-text-xs)', marginTop: 6, borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ textAlign: 'start', paddingInlineEnd: 16 }}>Battle elapsed</th><th style={{ textAlign: 'start', paddingInlineEnd: 16 }}>pm-AMM</th><th style={{ textAlign: 'start' }}>Constant</th></tr></thead>
            <tbody>{[0, 0.25, 0.5, 0.75, 0.9, 1].map((t) => <tr key={t}><td>{pct(t)}</td><td>{pct(pm(t))}</td><td>100%</td></tr>)}</tbody>
          </table>
        </details>
      </div>
    </section>
  );
}
