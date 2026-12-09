// Pure settlement rules (no DB, no chain) — used by the worker (battles.ts) and /stats, and unit-tested.

/** Readings later than this after end_ts don't count (and a late end snapshot is flagged) — except the end reading itself. */
export const END_GRACE_MS = 120_000;
/** How far past the window the end reading itself may land and still count (a slow tick). Later than that it could
 *  include viewers or follows after the end, so the battle goes to review instead. */
export const END_READING_SLACK_MS = 60_000;
/** Share of the battle during which the on-chain market accepts trades. */
export const TRADING_SHARE = 0.9;

interface OutcomeMarket {
  kind?: string; metric: string; rule?: { threshold?: number } | null; start_ts: Date; end_ts: Date;
}
export interface Reading { side: "a" | "b"; value: string | number; taken_at: Date }

/** Over/under markets: one channel vs a fixed line (side_b is null). */
export const lineOf = (m: { kind?: string; rule?: { threshold?: number } | null }) =>
  m.kind === "over_under" && typeof m.rule?.threshold === "number" ? m.rule.threshold : undefined;

/** When on-chain trading ends (createBattle: max(300 s, 90% of the battle) after the start). */
export const tradingEndOf = (m: { start_ts: Date; end_ts: Date }) => {
  const start = m.start_ts.getTime();
  return start + Math.max(300_000, Math.round((m.end_ts.getTime() - start) * TRADING_SHARE / 1000) * 1000);
};

/**
 * Outcome from the readings inside the window (up to END_GRACE_MS after the end, or up to the end reading when it was
 * taken on time but landed a little later: `endReadingAt`, so a slow tick never decides on an older reading — capped at
 * END_READING_SLACK_MS past the window; a later one is ignored here and the worker sends the battle to review):
 * peak = max per side, follower_gain = last − first. YES = side A (or Over) wins.
 * `flagged` = not safe to auto-settle (tie, missing data, or a gap that could hide the peak) → admin review.
 */
export function decideOutcome(m: OutcomeMarket, allRows: Reading[], maxGapMs: number, endReadingAt?: number) {
  const cutoff = Math.max(m.end_ts.getTime() + END_GRACE_MS, countedEndReading(m, endReadingAt));
  const rows = allRows.filter((r) => r.taken_at.getTime() <= cutoff).sort((x, y) => x.taken_at.getTime() - y.taken_at.getTime());
  if (m.kind === "go_live") return decideGoLive(m, rows, maxGapMs);
  const series = (s: "a" | "b") => rows.filter((r) => r.side === s).map((r) => Number(r.value));
  const score = (s: "a" | "b") => {
    const v = series(s);
    if (!v.length) return null;
    return m.metric === "peak_viewers" ? Math.max(...v) : v[v.length - 1] - v[0];
  };
  const line = lineOf(m);
  const a = score("a");
  const b = line !== undefined ? line : score("b"); // over/under: A against the line (YES = over)
  const first = (s: "a" | "b") => series(s)[0] ?? null;
  const last = (s: "a" | "b") => series(s).at(-1) ?? null;
  const outcome: "yes" | "no" = a !== null && b !== null && a > b ? "yes" : "no";
  // Peak viewers is a running maximum: a long hole in the readings could hide the real peak, so a gap over
  // maxGapMs (from the start, or between readings) sends it to review. Follower totals are cumulative —
  // last − first is exact whatever happened in between — so only a late first reading matters there.
  // A recorded peak above an over/under line makes YES certain whatever was missed (gaps can only hide a
  // higher peak), so that case is never flagged.
  let gapMin = 0;
  const decidedOver = line !== undefined && m.metric === "peak_viewers" && a !== null && a > line;
  if (!decidedOver) {
    for (const s of line !== undefined ? (["a"] as const) : (["a", "b"] as const)) {
      const ts = [m.start_ts.getTime(), ...rows.filter((r) => r.side === s).map((r) => r.taken_at.getTime())];
      const upTo = m.metric === "peak_viewers" ? ts.length : Math.min(2, ts.length); // follower: start gap only
      for (let i = 1; i < upTo; i++) gapMin = Math.max(gapMin, (ts[i] - ts[i - 1]) / 60_000);
    }
  }
  const gappy = gapMin * 60_000 > maxGapMs;
  // Ties, missing data and gappy peaks are NOT auto-settled (pm-AMM is binary, so "no" would silently pay B).
  // Exactly on an over/under line is not a tie: the question is "over" the line, so it is Under (NO).
  const flagged = a === null || b === null || (a === b && line === undefined) || gappy;
  return { a, b, outcome, flagged, first, last, gappy, gapMin: Math.round(gapMin) };
}

/**
 * Go-live: each reading's value is the live stream's start time (unix seconds), or 0 when offline.
 * YES if any reading shows a stream that started at or before the deadline (Twitch's started_at, so a stream
 * that began 30 s before the deadline and was first seen by the next reading still counts). NO otherwise —
 * but a gap between readings could hide a short stream, so a NO with a gap goes to review.
 */
function decideGoLive(m: OutcomeMarket, rows: Reading[], maxGapMs: number) {
  const end = m.end_ts.getTime();
  const starts = rows.filter((r) => r.side === "a").map((r) => Number(r.value) * 1000).filter((t) => t > 0);
  const wentLive = starts.some((t) => t <= end);
  const ts = [m.start_ts.getTime(), ...rows.filter((r) => r.side === "a" && r.taken_at.getTime() <= end).map((r) => r.taken_at.getTime())];
  let gapMin = 0;
  for (let i = 1; i < ts.length; i++) gapMin = Math.max(gapMin, (ts[i] - ts[i - 1]) / 60_000);
  // No reading after the deadline-ish: the tail may hide a stream too.
  const lastAt = ts[ts.length - 1];
  gapMin = Math.max(gapMin, (end - lastAt) / 60_000);
  const gappy = !wentLive && gapMin * 60_000 > maxGapMs;
  // Already live when the market opened (Helix can lag a fresh stream by a minute or two): not a fair YES.
  const liveBeforeOpen = starts.some((t) => t < m.start_ts.getTime());
  const flag = () => (starts.length ? 1 : 0);
  return { a: wentLive ? 1 : 0, b: 0, outcome: (wentLive ? "yes" : "no") as "yes" | "no", flagged: !rows.length || gappy || liveBeforeOpen, liveBeforeOpen, first: flag, last: flag, gappy, gapMin: Math.round(gapMin) };
}

/**
 * "Who peaks highest": every leg's peak (side a readings) inside the window; the unique highest wins.
 * Review when there is no data, a tie at the top, or a gap in a LOSING leg's readings (a gap could hide a
 * higher peak there; a gap in the winner's readings can only hide a higher peak for the winner).
 */
export function decideGroup(m: { start_ts: Date; end_ts: Date }, legs: Reading[][], maxGapMs: number, endReadingAt?: number) {
  const cutoff = Math.max(m.end_ts.getTime() + END_GRACE_MS, countedEndReading(m, endReadingAt));
  const info = legs.map((rows) => {
    const r = rows.filter((x) => x.side === "a" && x.taken_at.getTime() <= cutoff).sort((x, y) => x.taken_at.getTime() - y.taken_at.getTime());
    const ts = [m.start_ts.getTime(), ...r.map((x) => x.taken_at.getTime())];
    let gap = 0;
    for (let i = 1; i < ts.length; i++) gap = Math.max(gap, ts[i] - ts[i - 1]);
    return { peak: r.length ? Math.max(...r.map((x) => Number(x.value))) : null, gapMin: Math.round(gap / 60_000), gappy: gap > maxGapMs };
  });
  const peaks = info.map((x) => x.peak);
  const top = Math.max(...peaks.map((p) => p ?? -1));
  const atTop = peaks.flatMap((p, i) => (p === top ? [i] : []));
  const winner = atTop.length === 1 && top >= 0 ? atTop[0] : null;
  const missing = peaks.some((p) => p === null);
  const gappyLoser = info.findIndex((x, i) => x.gappy && i !== winner);
  const reason = missing ? "missing data" : winner === null ? "tie at the top"
    : gappyLoser >= 0 ? `data gap of ${info[gappyLoser].gapMin} min in leg ${gappyLoser + 1} (its peak may have been missed)` : null;
  return { peaks, winner, reason };
}

/**
 * Whether a transaction's logs show the pm-AMM program resolving a market (or a group leg): the instruction line
 * must directly follow that program's own "invoke" line. Any program can log "Instruction: ResolveMarket", so
 * matching the line alone would let a stranger's transaction that merely lists our market pass as the proof.
 */
export function isPmAmmResolve(logs: readonly string[] | null | undefined, programId: string): boolean {
  if (!logs) return false;
  const invoke = `Program ${programId} invoke [`;
  return logs.some((l, i) => i > 0 && /^Program log: Instruction: Resolve(Market|GroupLeg)$/.test(l) && logs[i - 1].startsWith(invoke));
}

/**
 * Whether an end reading taken at `atMs` is too late to count (the battle goes to review): more than the grace period
 * plus END_READING_SLACK_MS after it was due. Judged by when the reading was TAKEN, not when the tick started: a tick
 * that starts on time but reaches the market minutes later (many battles ending together) must not count it either.
 * Go-live markets keep reading through the grace period after the deadline (a stream that started just before it may
 * not be on Helix yet), so their end reading is only due once that period is over.
 */
export function endReadingLate(m: { kind?: string; end_ts: Date }, atMs: number): boolean {
  return atMs > endDue(m) + END_GRACE_MS + END_READING_SLACK_MS;
}
const endDue = (m: { kind?: string; end_ts: Date }) => m.end_ts.getTime() + (m.kind === "go_live" ? END_GRACE_MS : 0);
/** The end reading's time if it may count, else 0 (too late: only readings inside the normal window count). */
const countedEndReading = (m: { kind?: string; end_ts: Date }, at?: number) => (at !== undefined && !endReadingLate(m, at) ? at : 0);

/**
 * A market whose result is already known while its on-chain trading is still open (line crossed early, streamer went
 * live): the house's liquidity must come out, or anyone calling pm-AMM directly could buy the known winner at the
 * pool's old price. A minute of margin: a withdrawal racing the on-chain end would only fail and be retried.
 */
/**
 * Close picks early when the result already looks decided: Hypewar's estimate gives one side ≥ 95% (backtest 9 Dec:
 * ≥ 90% calls held 91–100% of the time on the recalibrated model; 95% leaves margin). Not for group legs or
 * go-live (the estimate isn't good enough there), and only while on-chain trading is still open for more than a minute.
 * pm-AMM can't pause a market or set its price, so closing = taking the house's liquidity out.
 */
export const DECIDED_P = 0.95;
export function looksDecided(m: { kind: string; status: string; start_ts: Date; end_ts: Date }, p: number | null | undefined, nowMs: number): boolean {
  if (m.kind === "group_leg" || m.kind === "go_live" || m.status !== "open") return false;
  if (typeof p !== "number" || !Number.isFinite(p)) return false;
  return (p >= DECIDED_P || p <= 1 - DECIDED_P) && tradingEndOf(m) > nowMs + 60_000;
}

export function needsLpPull(m: { kind: string; status: string; start_ts: Date; end_ts: Date }, nowMs: number): boolean {
  return m.kind !== "group_leg" && (m.status === "proposed" || m.status === "review") && tradingEndOf(m) > nowMs + 60_000;
}

/**
 * LP recovery: whether a failed claim step means there is nothing to claim. Only the program's own "nothing here"
 * answers count: InsufficientBalance (6006, claim_winnings with no winning tokens), NoResidualsToClaim (6011,
 * claim_lp_residuals with nothing left) and a missing LP position. Any other refusal — MarketNotResolved from an RPC
 * node that hasn't seen the resolve yet, InsufficientVault, MathOverflow — and anything transient (RPC error, expired
 * blockhash, a resolver without SOL for fees) is retried next tick: marking it done would leave the house's money in
 * the market for good.
 */
const NOTHING_CODES = new Set([6006, 6011]);
export function isNothingToClaim(msg: string): boolean {
  if (/AccountNotInitialized|could not find|\b(InsufficientBalance|NoResidualsToClaim)\b/.test(msg)) return true;
  const hex = msg.match(/custom program error: 0x([0-9a-f]+)/i);
  const num = msg.match(/Error Number: (\d+)/);
  const code = hex ? parseInt(hex[1], 16) : num ? Number(num[1]) : NaN;
  return NOTHING_CODES.has(code);
}

/** /stats: what a user transaction on a market was, from the signer's mUSDC change. */
export function classifyTx(d: number, blockTimeSec: number, tradingEndMs: number): "bet" | "sale" | "claim" | "none" {
  if (d < -1e-6) return "bet";
  if (d > 1e-6) return blockTimeSec * 1000 >= tradingEndMs ? "claim" : "sale";
  return "none";
}
