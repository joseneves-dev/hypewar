// Pure parts of the daily slate (no DB, no Twitch, no RPC) — unit-tested. See slate.ts.

export interface LiveChannel { id: string; login: string; viewers: number }

/**
 * The UTC day a slate is due for, or null before the slate hour. Any time from `hourUtc` to midnight counts (not just
 * that hour), so a restart or a deploy during the hour doesn't skip the day; the DB row per day keeps it to one run.
 */
export function slateDay(nowMs: number, hourUtc: number): string | null {
  const d = new Date(nowMs);
  if (d.getUTCHours() < hourUtc) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Head-to-head pairs of live channels with similar audiences (a peak-viewer battle between 20k and 2k is decided at
 * the start). Biggest audiences first; each channel in at most one pair; channels in `exclude` (already in an open
 * battle, by id or login) and below `minViewers` left out. Adjacent channels by viewer count are paired when the bigger
 * has at most `maxRatio` times the smaller's viewers; otherwise the bigger one is skipped and the next tried.
 * Returns every acceptable pair (more than needed: creation can still refuse one, e.g. too few followers).
 */
export function pairChannels(streams: LiveChannel[], o: { minViewers: number; maxRatio: number; exclude: Set<string> }): [LiveChannel, LiveChannel][] {
  const seen = new Set<string>();
  const pool = streams
    .filter((s) => s.viewers >= o.minViewers && !o.exclude.has(s.id) && !o.exclude.has(s.login.toLowerCase()))
    .filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)))
    .sort((a, b) => b.viewers - a.viewers || a.login.localeCompare(b.login));
  const pairs: [LiveChannel, LiveChannel][] = [];
  for (let i = 0; i + 1 < pool.length; ) {
    const [a, b] = [pool[i], pool[i + 1]];
    if (a.viewers <= b.viewers * o.maxRatio) { pairs.push([a, b]); i += 2; } else i += 1;
  }
  return pairs;
}

/** Enough in the resolver wallet for one more battle: its liquidity plus a margin, and SOL for the transactions
 *  (same floors as scripts/create-batch.ts). */
export const SLATE_MIN_SOL = 0.9;
export function fundsOk(f: { usdc: number; sol: number }, liquidity: number): boolean {
  return f.usdc >= liquidity + 5 && f.sol >= SLATE_MIN_SOL;
}
