/*
 * Hypewar "fair odds" model — time-aware win probability for side A from live data.
 * Same Gaussian random-walk idea pm-AMM is built on:
 *
 *   P(A wins) = Φ( expectedLead / (σ · √timeLeft) )
 *
 * - lead: how far A is ahead now. Peak viewers → difference of the peaks so far;
 *   follower gain → difference of followers gained since the start.
 * - drift (follower gain only): the gain-rate difference over the battle so far, projected to the end,
 *   weighted by how much of the battle we've seen, with the rate's own uncertainty (±50%) added to the
 *   spread — so a trend from the first hours can't claim 98% on its own.
 * - σ: volatility of the A−B difference per √second, measured from the snapshots
 *   (falls back to a prior when there are too few readings).
 * With lots of time left a lead is uncertain (≈50%); near the end the same lead is decisive.
 * Peak viewers is approximate (the result is the maximum reached, not the final value).
 * Over/under (opts.line): one channel against a fixed line (side b ignored); P = chance of finishing OVER.
 *  - peak viewers: once the peak passes the line it's decided (P→1). Below it, peakOverProbability():
 *    fitted to 191 channel-hours of our own Twitch readings (67 channels, Dec 2026), see that function.
 *  - follower gain: Φ((gain + drift·t − line) / σ√t), with σ scaled by the line (a realistic gain size).
 * opts.widen (> 1) widens σ, e.g. for opening odds from a single reading.
 * Recalibrated 9 Dec 2026 against the settled battles + 3.5 days of readings (log-loss in brackets, before → after):
 *  - follower gain: σ floor 0.25 → 0.10 of the prior, no cap on the projected trend (0.288 → 0.235; 72 h 0.445 → 0.332);
 *  - head-to-head peaks: spread uses at most 6 h of time left, and a side that hasn't streamed yet in the battle
 *    keeps a floor chance (it can still go live and win) (22 settled: 0.254 → 0.220; 72 h 0.439 → 0.299);
 *  - over/under: each later day counts 0.35 of a fresh chance (21 settled: 0.452 → 0.367).
 *
 * NOTE: keep in sync with app/src/hypewar/model.ts (same file).
 */
export type ModelMetric = "peak_viewers" | "follower_gain";
export interface ModelPoint { t: number; a: number; b: number } // t in ms
export interface ModelResult { p: number; lead: number; expectedLead: number; sigma: number; tLeftSec: number; points: number }

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7). */
export function normCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

/**
 * Chance a channel's peak reaches `line` before the end, from its current audience `ref` (log scale).
 * Today's stream: reflection principle on log-viewers, 2·(1 − Φ(ln k / σ)), k = line / ref, with a
 * fat-tailed, slow-growing σ fitted to our readings: σ = (0.09 + 0.40·ln k) · h^0.25 (h = hours left in a
 * stream, at most 6). Measured vs fitted, within 1 h: ≥1.1× 47% (46%), ≥1.25× 18% (21%), ≥1.5× 10% (11%), ≥2× 6% (6%);
 * within 2 h: ≥1.25× 30% (30%). Each further full day (multi-day battles) is one more stream whose peak is
 * log-normal around 1.15 × ref with σ 0.3, weighted 0.35 (after day 1 only 1 of 23 multi-day lines was crossed).
 * Offline now: today counts as nothing; only the later days.
 */
export function peakOverProbability(ref: number, line: number, tLeftSec: number, liveNow: boolean): number {
  if (tLeftSec <= 0) return 0;
  if (!(ref > 0)) return 0.5; // never seen live: no basis either way
  const k = line / ref;
  if (k <= 1) return liveNow ? 1 : 0.9;
  const g = Math.log(k);
  const SESSION_SEC = 6 * 3600;
  const DAY_SEC = 86_400;
  const h = Math.max(1 / 60, Math.min(tLeftSec, SESSION_SEC) / 3600);
  const pToday = liveNow ? Math.min(1, 2 * (1 - normCdf(g / ((0.09 + 0.40 * Math.min(g, Math.LN2)) * h ** 0.25)))) : 0;
  const days = liveNow
    ? (tLeftSec >= 18 * 3600 ? Math.floor((tLeftSec - 18 * 3600) / DAY_SEC) + 1 : 0)
    : Math.max(0, Math.floor((tLeftSec - SESSION_SEC) / DAY_SEC)) + Math.min(1, Math.floor(tLeftSec / (12 * 3600)));
  const pDay = 0.35 * (1 - normCdf(Math.log(k / 1.15) / 0.3));
  return 1 - (1 - pToday) * (1 - pDay) ** days;
}

/**
 * Go-live: chance an offline channel starts a stream within `tLeftSec`. Assumption (stated, not fitted — we
 * have no history of stream start times yet): big channels stream about once a day at a roughly random time
 * from our point of view, so P = 1 − exp(−t / 16 h): 6 h → 31%, 12 h → 53%, 24 h → 78%. Already live → 1.
 */
export function goLiveProbability(tLeftSec: number, liveBeforeDeadline: boolean): number {
  if (liveBeforeDeadline) return 1;
  if (tLeftSec <= 0) return 0;
  return Math.min(0.98, Math.max(0.02, 1 - Math.exp(-tLeftSec / (16 * 3600))));
}

/**
 * "Who peaks highest" across N channels, built from the calibrated head-to-head model: p(i beats j) for every
 * pair (readings matched by minute), then P(i is highest) ∝ ∏ p(i beats j), normalised. For two channels this
 * is exactly the head-to-head price.
 */
export function groupProbabilities(series: { t: number; v: number }[][], endMs: number, nowMs = Date.now()): number[] {
  const n = series.length;
  if (n < 2) return series.map(() => 1);
  const byMin = series.map((s) => new Map(s.map((p) => [Math.round(p.t / 60_000), p.v])));
  const has = byMin.map((m) => m.size > 0);
  const peak = series.map((s) => Math.max(-1, ...s.map((p) => p.v)));
  // Decided: the highest peak wins (a tie splits).
  if (nowMs >= endMs && has.some(Boolean)) {
    const top = Math.max(...peak);
    const n = peak.filter((p) => p === top).length;
    return peak.map((p) => (p === top ? 1 / n : 0));
  }
  // Every minute either channel was read, each side carried forward from its last reading (back-filled before
  // its first), so a peak is never dropped because the rival had no reading that minute.
  const pair = (i: number, j: number) => {
    const mins = [...new Set([...byMin[i].keys(), ...byMin[j].keys()])].sort((x, y) => x - y);
    const first = (m: Map<number, number>) => m.get(Math.min(...m.keys()))!;
    let a = first(byMin[i]), b = first(byMin[j]);
    const pts: ModelPoint[] = mins.map((k) => {
      a = byMin[i].get(k) ?? a; b = byMin[j].get(k) ?? b;
      return { t: k * 60_000, a, b };
    });
    const p = fairProbability(pts, "peak_viewers", endMs, nowMs)?.p;
    return Math.min(0.995, Math.max(0.005, p ?? 0.5));
  };
  // A leg with no readings yet keeps a neutral 1/n; the others share the rest.
  const live = series.map((_, i) => i).filter((i) => has[i]);
  const out = series.map(() => 1 / n);
  if (live.length < 2) return out;
  const score = live.map((i) => live.reduce((s, j) => (j === i ? s : s * pair(i, j)), 1));
  const total = score.reduce((s, x) => s + x, 0);
  const mass = live.length / n;
  live.forEach((i, k) => { out[i] = (score[k] / total) * mass; });
  return out;
}

/** Prior volatility (per √s) when there isn't enough data: ~4%/√min of the audience for viewers (best log-loss
 *  for opening odds in a backtest of 2,041 one-hour and 750 two-hour head-to-heads built from our readings). */
function priorSigma(metric: ModelMetric, scale: number): number {
  return metric === "peak_viewers" ? (Math.max(50, scale) * 0.04) / Math.sqrt(60) : Math.max(1, scale * 0.25) / Math.sqrt(60);
}

export function fairProbability(series: ModelPoint[], metric: ModelMetric, endMs: number, nowMs = Date.now(), opts: { line?: number; widen?: number } = {}): ModelResult | null {
  const line = opts.line;
  const widen = Math.max(1, opts.widen ?? 1);
  if (line !== undefined) series = series.map((p) => ({ ...p, b: 0 })); // over/under: compare A with the line
  if (!Number.isFinite(endMs) || !Number.isFinite(nowMs)) return null;
  const pts = [...series].filter((p) => Number.isFinite(p.a) && Number.isFinite(p.b)).sort((x, y) => x.t - y.t);
  if (!pts.length) return null;
  const last = pts[pts.length - 1];
  const first = pts[0];
  const tLeftSec = Math.max(0, (endMs - nowMs) / 1000);

  // Lead now
  let lead: number;
  let drift = 0; // per second, follower gain only
  if (metric === "peak_viewers") {
    lead = line !== undefined ? Math.max(...pts.map((p) => p.a)) - line : Math.max(...pts.map((p) => p.a)) - Math.max(...pts.map((p) => p.b));
  } else {
    lead = (last.a - first.a) - (line !== undefined ? line : last.b - first.b);
    // Gain-rate difference over the whole battle so far (a few minutes of readings is far too noisy to project).
    const dt = (last.t - first.t) / 1000;
    if (dt > 0) drift = ((last.a - first.a) - (last.b - first.b)) / dt;
  }
  // Volatility of the difference per √s from consecutive snapshots
  const incs: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const dt = (pts[i].t - pts[i - 1].t) / 1000;
    if (dt < 20) continue;
    const dd = (pts[i].a - pts[i].b) - (pts[i - 1].a - pts[i - 1].b);
    incs.push(dd / Math.sqrt(dt));
  }
  // Viewers: audience size. Follower gain: size of the gains so far (totals would swamp them).
  const scale = metric === "peak_viewers" ? (line !== undefined ? last.a : (last.a + last.b) / 2) : Math.max(10, line ?? 0, Math.abs(last.a - first.a), Math.abs(last.b - first.b));
  let sigma = priorSigma(metric, scale);
  if (incs.length >= 3) {
    const mean = incs.reduce((s, x) => s + x, 0) / incs.length;
    const sd = Math.sqrt(incs.reduce((s, x) => s + (x - mean) ** 2, 0) / (incs.length - 1));
    sigma = Math.max(sd, priorSigma(metric, scale) * (metric === "peak_viewers" ? 0.25 : 0.1)); // never fully trust a calm sample
    // Head-to-head peaks: a peak already reached is locked in, so the gap moves less than the raw readings do.
    // Backtest mid-battle (same data): ×0.5 cut log-loss 0.202 → 0.18 and fixed under-confidence
    // (said 30% → happened 11%; now 30% → 24–27%).
    if (metric === "peak_viewers" && line === undefined) sigma *= 0.5;
  }

  // Projected trend (follower gain): rates change with time of day and stream schedules, so
  //  - trust it in proportion to how much of the battle we've seen: w = elapsed / (elapsed + time left),
  //  - and add the uncertainty of the rate itself (±50% of the raw projection) to the spread.
  const elapsedSec = Math.max(0, (last.t - first.t) / 1000);
  const w = elapsedSec + tLeftSec > 0 ? elapsedSec / (elapsedSec + tLeftSec) : 1;
  const expectedLead = lead + drift * tLeftSec * w;
  const rateSd = 0.5 * Math.abs(drift) * tLeftSec;

  sigma *= widen;
  let p: number;
  if (line !== undefined && metric === "peak_viewers") {
    // Peak over/under: decided once crossed; otherwise P(running max reaches the line before the end).
    // Reference audience: now if live, else the typical (median) live reading seen in the battle.
    const live = pts.map((x) => x.a).filter((v) => v > 0).sort((x, y) => x - y);
    const ref = last.a > 0 ? last.a : live.length ? live[Math.floor(live.length / 2)] : 0;
    if (lead > 0) p = 1;
    else p = peakOverProbability(ref, line, tLeftSec, last.a > 0);
  } else if (tLeftSec <= 0) p = expectedLead > 0 ? 1 : expectedLead < 0 ? 0 : 0.5;
  else if (metric === "peak_viewers") p = normCdf(expectedLead / (sigma * Math.sqrt(Math.min(tLeftSec, 6 * 3600)))); // a peak is set within a stream
  else p = normCdf(expectedLead / Math.sqrt(sigma * sigma * tLeftSec + rateSd * rateSd));
  if (metric === "peak_viewers" && line === undefined && tLeftSec > 0) {
    // A side that hasn't streamed yet in this battle isn't a side with 0 viewers: it can still go live and win.
    // Floor = 0.35 × chance it goes live in the time left, fading as the battle goes on without it.
    const mA = Math.max(...pts.map((x) => x.a)), mB = Math.max(...pts.map((x) => x.b));
    const floor = 0.35 * Math.min(0.98, 1 - Math.exp(-tLeftSec / (16 * 3600))) * Math.exp(-elapsedSec / (96 * 3600));
    if (mB <= 0 && mA > 0) p = Math.min(p, 1 - floor);
    if (mA <= 0 && mB > 0) p = Math.max(p, floor);
  }
  p = Math.min(0.98, Math.max(0.02, p));
  return { p, lead, expectedLead, sigma, tLeftSec, points: pts.length };
}
