/*
 * Hypewar "fair odds" model — time-aware win probability for side A from live data.
 * Same Gaussian random-walk idea pm-AMM is built on:
 *
 *   P(A wins) = Φ( expectedLead / (σ · √timeLeft) )
 *
 * - lead: how far A is ahead now. Peak viewers → difference of the peaks so far;
 *   follower gain → difference of followers gained since the start.
 * - drift (follower gain only): the gain-rate difference over the battle so far, projected to the end,
 *   weighted by how much of the battle we've seen, capped at ±1σ√t, with the rate's own uncertainty
 *   (±50%) added to the spread — so a trend from the first hours can't claim 98% on its own.
 * - σ: volatility of the A−B difference per √second, measured from the snapshots
 *   (falls back to a prior when there are too few readings).
 * With lots of time left a lead is uncertain (≈50%); near the end the same lead is decisive.
 * Peak viewers is approximate (the result is the maximum reached, not the final value).
 * Over/under (opts.line): one channel against a fixed line (side b ignored); P = chance of finishing OVER.
 *  - peak viewers: once the peak passes the line it's decided (P→1); below it, the chance the running
 *    maximum ever reaches the line is 2·(1 − Φ(gap / σ√t)) (reflection principle), gap = line − current.
 *  - follower gain: Φ((gain + drift·t − line) / σ√t), with σ scaled by the line (a realistic gain size).
 * opts.widen (> 1) widens σ, e.g. for opening odds from a single reading.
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

/** Prior volatility (per √s) when there isn't enough data: ~2%/√min of the audience for viewers. */
function priorSigma(metric: ModelMetric, scale: number): number {
  return metric === "peak_viewers" ? (Math.max(50, scale) * 0.02) / Math.sqrt(60) : Math.max(1, scale * 0.25) / Math.sqrt(60);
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
    sigma = Math.max(sd, priorSigma(metric, scale) * 0.25); // never fully trust a calm sample
  }

  // Projected trend (follower gain): rates change with time of day and stream schedules, so
  //  - trust it in proportion to how much of the battle we've seen: w = elapsed / (elapsed + time left),
  //  - cap it at ±1σ√t,
  //  - and add the uncertainty of the rate itself (±50% of the raw projection) to the spread.
  const elapsedSec = Math.max(0, (last.t - first.t) / 1000);
  const w = elapsedSec + tLeftSec > 0 ? elapsedSec / (elapsedSec + tLeftSec) : 1;
  const driftCap = sigma * Math.sqrt(tLeftSec);
  const expectedLead = lead + Math.max(-driftCap, Math.min(driftCap, drift * tLeftSec * w));
  const rateSd = 0.5 * Math.abs(drift) * tLeftSec;

  sigma *= widen;
  let p: number;
  if (line !== undefined && metric === "peak_viewers") {
    // Peak over/under: decided once crossed; otherwise P(running max reaches the line before the end).
    const gap = line - last.a;
    if (lead > 0) p = 1;
    else if (tLeftSec <= 0) p = 0;
    else p = Math.min(1, 2 * (1 - normCdf(Math.max(0, gap) / (sigma * Math.sqrt(tLeftSec)))));
  } else if (tLeftSec <= 0) p = expectedLead > 0 ? 1 : expectedLead < 0 ? 0 : 0.5;
  else p = normCdf(expectedLead / Math.sqrt(sigma * sigma * tLeftSec + rateSd * rateSd));
  p = Math.min(0.98, Math.max(0.02, p));
  return { p, lead, expectedLead, sigma, tLeftSec, points: pts.length };
}
