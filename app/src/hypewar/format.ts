import type { Market, Platform, Side } from './types';

export const SWAP_FEE = 0.02; // pm-AMM: 2% on the USDC leg

/** An amount of the test token: "59.49 mUSDC" (never "$": it has no cash value). */
export const musdc = (n: number, dp = 2) =>
  `${n.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })} mUSDC`;

export const compact = (n: number) =>
  Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

export const pct = (p: number) => `${Math.round(p * 100)}%`;

/** Decimal odds for a side bought at price p, after the 2% fee (what a small pick actually pays; a big pick also moves
 *  the price, which the pick slip shows). A 50/50 battle reads 1.96x, like a bookmaker's odds with the cut built in. */
export const multiplier = (p: number) => (p > 0 ? (1 - SWAP_FEE) / p : 0);

export const priceOf = (m: Market, side: Side) => (side === 'a' ? m.priceA : 1 - m.priceA);

/**
 * Estimated outcome tokens for `usdc` spent on `side` — linear approximation
 * (fee off the input, no curve slippage). The real quote comes from
 * @pm-amm/sdk/math once wired to chain.
 */
export const estShares = (usdc: number, price: number) => (price > 0 ? (usdc * (1 - SWAP_FEE)) / price : 0);

export function timeLeft(endTs: number, now: number): string {
  const s = Math.max(0, Math.floor((endTs - now) / 1000));
  if (s === 0) return 'Ended';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export const PLATFORM: Record<Platform, { label: string; color: string }> = {
  twitch: { label: 'Twitch', color: '#9146FF' },
  youtube: { label: 'YouTube', color: '#FF0033' },
  instagram: { label: 'Instagram', color: '#E1306C' },
  tiktok: { label: 'TikTok', color: '#25F4EE' },
};

export const KIND_LABEL: Record<Market['kind'], string> = {
  battle: 'Battle',
  live_battle: 'Head-to-head',
  go_live: 'Go-live',
  group_leg: 'Who peaks highest',
  over_under: 'Over / under',
  milestone: 'Milestone',
};

/** Labels for the two outcomes of a market. */
export function sideLabel(m: Market, side: Side): string {
  if (m.b) return side === 'a' ? m.a.displayName : m.b.displayName;
  return side === 'a' ? 'Yes' : 'No';
}

/** Betting closes in the app for the last 10% of a battle (late bets on public data would drain the LP). */
const CUTOFF_SHARE = 0.1;
export const bettingClosesAt = (m: Market) => m.endTs - Math.max(60_000, (m.endTs - m.startTs) * CUTOFF_SHARE);
export const isBettingOpen = (m: Market, now: number) => m.status === 'live' && !m.picksClosed && now < bettingClosesAt(m);
/** What the odds bar's caption should say: closed early, still at the opening price, or moved by picks. */
export const oddsCaption = (m: Market) =>
  m.picksClosed ? 'Picks closed early · Hypewar estimate' : m.picksKnown && m.traders === 0 && m.status === 'live' ? (m.houseRepriced ? 'Hypewar estimate · no picks yet' : 'Opening odds · no picks yet') : 'Crowd odds';

/** Peak-viewer battles are decided by each side's highest reading, not the latest one. */
export const isPeak = (m: Market) => /peak/i.test(m.metric);

/**
 * "3 Jan, 14:00" in the visitor's time zone — or, with utc (the server render and the first browser render, which must
 * match it), "3 Jan, 14:00 UTC": the server doesn't know the visitor's zone, and differing text would break hydration.
 */
export function dayTime(ts: number, utc = false): string {
  const s = new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', ...(utc ? { timeZone: 'UTC' } : {}) });
  return utc ? `${s} UTC` : s;
}

/** "21:35" today, else "3 Jan, 14:00" — local time. */
export function shortWhen(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
}

/**
 * The number that decides the battle for one side: the peak so far for peak-viewer
 * battles (readings up to 2 min after the end, or the end reading itself if it landed a little later — same rule as
 * the settlement), otherwise the latest reading.
 */
export function scoreOf(m: Market, side: Side): number | null {
  const pts = m.series.filter((p) => p.t <= Math.max(m.endTs + 120_000, m.endReadingAt ?? 0));
  const val = (p: { a: number; b?: number }) => (side === 'a' ? p.a : p.b ?? 0);
  if (!pts.length) return null;
  return isPeak(m) ? Math.max(...pts.map(val)) : val(pts[pts.length - 1]);
}

export const MAX_STAKE = 10_000;
/** Stake input: digits and one decimal point, at most 2 decimals, capped at MAX_STAKE. A comma is a decimal point: phone
 *  keypads in Portuguese, French, German… type "2,5", which must not become 25. */
export function cleanStake(raw: string): string {
  let v = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dot = v.indexOf('.');
  if (dot !== -1) v = v.slice(0, dot + 1) + v.slice(dot + 1).replace(/\./g, '').slice(0, 2);
  if (Number(v) > MAX_STAKE) v = String(MAX_STAKE);
  return v;
}
