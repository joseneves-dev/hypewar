/* A creator's battle: Hypewar suggests opening odds (quote), builds the market transaction with the creator's pool in it
 * (open: Hypewar signs as the settler), the creator signs and sends it, then the API opens the battle (confirm). */
import { API_URL } from './config';

export type CreateKind = 'battle' | 'over_under' | 'go_live';
export type CreateMetric = 'peak_viewers' | 'follower_gain' | 'goes_live';
export interface CreateInput { kind: CreateKind; metric: CreateMetric; a: string; b: string; line: string; minutes: number }
export interface Quote {
  title: string; kind: string; suggestedBps: number; line: number | null; metric: CreateMetric; minutes: number;
  sideA: { login: string; displayName: string; image: string }; sideB: { login: string; displayName: string; image: string } | null;
}
export const CREATE_LIMITS = { minLiquidity: 25, maxLiquidity: 1000, minPct: 5, maxPct: 95 };

/** What the API takes for this form (b for a battle, line for an over/under, neither for go-live). */
export function apiBody(i: CreateInput) {
  const a = i.a.trim().replace(/^@/, '').toLowerCase();
  if (i.kind === 'go_live') return { a, metric: 'goes_live', minutes: i.minutes };
  if (i.kind === 'over_under') return { a, line: Number(i.line), metric: i.metric, minutes: i.minutes };
  return { a, b: i.b.trim().replace(/^@/, '').toLowerCase(), metric: i.metric, minutes: i.minutes };
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${API_URL}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Something went wrong (${r.status}) — try again`);
  return j as T;
}

export const fetchQuote = (i: CreateInput) => post<Quote>('create/quote', apiBody(i));
export const openBattle = (i: CreateInput, creator: string, priceBps: number, liquidity: number) =>
  post<{ id: string; pda: string; title: string; tx: string; lastValidBlockHeight: number }>('create/open', { ...apiBody(i), creator, priceBps, liquidity });
export const confirmBattle = (id: string) => post<{ status: string }>(`create/${encodeURIComponent(id)}/confirm`, {});

/** The odds as the creator sees them: side A's (or Over's / "goes live"'s) chance in whole percent, kept in bounds. */
export const clampPct = (p: number) => Math.min(CREATE_LIMITS.maxPct, Math.max(CREATE_LIMITS.minPct, Math.round(p)));
