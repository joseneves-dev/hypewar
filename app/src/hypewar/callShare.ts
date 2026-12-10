/*
 * "I called it" share links: /battles/<id>/call?side=a&at=34&x=2.9 carries the player's pick, so the link preview
 * shows their call instead of the generic battle card. Everything in the URL comes from whoever made the link, so it's
 * validated and clamped here; whether the call won is never taken from the URL, only from the battle's settled result.
 * Copy is platform-neutral and free of betting words (free picks with test tokens).
 */
import type { BattleSummary } from './battleSummary';
import { SITE_URL } from './seo';

export type CallSide = 'a' | 'b';
export interface Call {
  side: CallSide;
  /** The side's chance (whole percent, 1–99) when the pick was made. */
  at?: number;
  /** What the pick returns per token if that side wins (1.0–100, one decimal). */
  x?: number;
}

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

const first = (p: Params, k: string): string | undefined => {
  const v = p instanceof URLSearchParams ? p.get(k) ?? undefined : p[k];
  return Array.isArray(v) ? v[0] : v;
};
const num = (v: string | undefined): number | undefined => {
  if (v === undefined || !/^\s*\d+(\.\d+)?\s*$/.test(v)) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Does a return of `x` fit a pick made at `at`%? A real pick returns about 100/at (at is the average price paid, fees
 * included), give or take at's rounding to a whole percent and x's to one decimal: allow 15% either way around that.
 * So "at 1% → 100x" and "at 34% → 2.9x" fit; "at 1% → 1x" and "at 60% → 100x" don’t.
 */
export function xFitsAt(at: number, x: number): boolean {
  const hi = (100 / Math.max(at - 0.5, 0.5)) * 1.15 + 0.05;
  const lo = (100 / (at + 0.5)) * 0.85 - 0.05;
  return x >= 1 && x >= lo && x <= hi;
}

/** The call in a share URL's query, or null without a valid side. A bad or missing at / x is just left out, and so is
 *  an x that doesn't fit at (someone edited the link): the card never shows a return the price couldn't give. */
export function parseCall(p: Params): Call | null {
  const side = first(p, 'side');
  if (side !== 'a' && side !== 'b') return null;
  const atN = num(first(p, 'at'));
  const xN = num(first(p, 'x'));
  const at = atN === undefined ? undefined : clamp(Math.round(atN), 1, 99);
  let x = xN === undefined ? undefined : clamp(Math.round(xN * 10) / 10, 1, 100);
  if (at !== undefined && x !== undefined && !xFitsAt(at, x)) x = undefined;
  return { side, ...(at === undefined ? {} : { at }), ...(x === undefined ? {} : { x }) };
}

/** A call from what the player paid for what they got: at = the average price, x = tokens back per token in. */
export function callFromTicket(side: CallSide, spent: number, back: number): Call {
  if (!(spent > 0) || !(back > 0)) return { side };
  return { side, at: clamp(Math.round((spent / back) * 100), 1, 99), x: clamp(Math.round((back / spent) * 10) / 10, 1, 100) };
}

/** The share page's path, with only the parts that pass parseCall. */
export function callPath(id: string, c: Call): string {
  const q = new URLSearchParams({ side: c.side });
  const v = parseCall({ side: c.side, at: c.at === undefined ? undefined : String(c.at), x: c.x === undefined ? undefined : String(c.x) });
  if (v?.at !== undefined) q.set('at', String(v.at));
  if (v?.x !== undefined) q.set('x', fmtX(v.x));
  return `/battles/${encodeURIComponent(id)}/call?${q.toString()}`;
}
export const callUrl = (id: string, c: Call) => `${SITE_URL}${callPath(id, c)}`;

/** 2.9 → "2.9", 10 → "10". */
export const fmtX = (x: number) => String(Math.round(x * 10) / 10);

/** "Called Ibai at 34% → 2.9x" for a call that won, "I'm on Ibai at 41%" while the battle is open, "I picked …" once
 *  it's over without a win. */
export function callHeadline(label: string, c: Call, status: 'won' | 'open' | 'over'): string {
  const at = c.at === undefined ? '' : ` at ${c.at}%`;
  if (status === 'won') return `Called ${label}${at}${c.x === undefined ? '' : ` → ${fmtX(c.x)}x`}`;
  return status === 'open' ? `I'm on ${label}${at}` : `I picked ${label}${at}`;
}

export const CHALLENGE = 'Can you beat me?';

/** Post text for "Share my pick" (the link preview shows the card). */
export function pickShareText(label: string, c: Call): string {
  return `${callHeadline(label, c, 'open')} on Hypewar 👀 ${CHALLENGE} Free picks with test tokens.`;
}

/** Post text for "Share win". */
export function winShareText(label: string, c: Call): string {
  return `${callHeadline(label, c, 'won')} on Hypewar ✅ ${CHALLENGE} Free picks with test tokens.`;
}

/** The picked side in words, from the battle's server data: a creator's name, or what the pick says about them. */
export function callLabel(s: BattleSummary, side: CallSide): string {
  const A = s.a.displayName;
  if (s.b) return side === 'a' ? A : s.b.displayName;
  if (s.groupOf) return side === 'a' ? `${A} for the top peak` : `${A} missing the top peak`;
  if (s.goLive) return side === 'a' ? `${A} going live` : `${A} staying offline`;
  if (s.line !== undefined) return `${A} ${side === 'a' ? 'over' : 'under'} ${s.line.toLocaleString('en-US')}`;
  return side === 'a' ? `${A}: yes` : `${A}: no`;
}

/** Won only when the battle is settled and that side won; open while it runs; over otherwise. */
export function callStatus(s: BattleSummary, side: CallSide): 'won' | 'open' | 'over' {
  if (s.state === 'settled') return s.winSide === side ? 'won' : 'over';
  return s.state === 'live' || s.state === 'upcoming' ? 'open' : 'over';
}
