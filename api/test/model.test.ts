import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fairProbability, goLiveProbability, groupProbabilities, normCdf, peakOverProbability, type ModelPoint } from "../src/model.ts";

const T0 = Date.UTC(2026, 11, 5, 20, 0);
const at = (m: number) => T0 + m * 60_000;
const series = (to: number, fa: (t: number) => number, fb: (t: number) => number): ModelPoint[] =>
  Array.from({ length: to + 1 }, (_, t) => ({ t: at(t), a: fa(t), b: fb(t) }));
const inRange = (p: number) => Number.isFinite(p) && p >= 0 && p <= 1;

test("normCdf matches known values", () => {
  assert.ok(Math.abs(normCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normCdf(1.96) - 0.975) < 1e-3);
  assert.ok(Math.abs(normCdf(-1.96) - 0.025) < 1e-3);
});

test("no data → null; one reading → a valid probability", () => {
  assert.equal(fairProbability([], "peak_viewers", at(60), at(0)), null);
  const r = fairProbability([{ t: at(0), a: 5000, b: 4000 }], "peak_viewers", at(60), at(0));
  assert.ok(r && inRange(r.p));
});

test("the side ahead is favoured, and more so as time runs out", () => {
  // a small lead (noisy sample) so the early odds are not already at the 98% cap
  const s = series(30, (t) => 5050 + (t % 2 ? 40 : -40), () => 5000);
  const mid = fairProbability(s, "peak_viewers", at(60), at(30))!;
  const late = fairProbability(s, "peak_viewers", at(31), at(30))!;
  assert.ok(mid.p > 0.5);
  assert.ok(late.p > mid.p);
});

test("symmetry: swapping sides gives 1 − p", () => {
  const s = series(20, (t) => 5000 + t * 30, (t) => 5200);
  const p = fairProbability(s, "peak_viewers", at(60), at(20))!.p;
  const q = fairProbability(s.map((x) => ({ ...x, a: x.b, b: x.a })), "peak_viewers", at(60), at(20))!.p;
  assert.ok(Math.abs(p + q - 1) < 1e-6);
});

test("at or after the end the leader gets the capped maximum (98%, never NaN)", () => {
  const s = series(60, () => 6000, () => 5000);
  for (const now of [at(60), at(90)]) {
    const r = fairProbability(s, "peak_viewers", at(60), now)!;
    assert.ok(inRange(r.p));
    assert.equal(r.p, 0.98); // odds are capped at 2–98% so the AMM never quotes a free win
  }
});

test("follower gain uses gains, not totals: a small channel gaining faster is favoured", () => {
  const s = series(120, (t) => 1_000_000 + t * 1, (t) => 10_000 + t * 5);
  const r = fairProbability(s, "follower_gain", at(7 * 24 * 60), at(120))!;
  assert.ok(r.p < 0.5);
  assert.ok(inRange(r.p));
});

test("an early follower lead over a week is not treated as certain", () => {
  // Real case (battle #5): A gained 1,050 vs 432 in the first hours of a 7-day battle.
  const s = series(180, (t) => 11_900_000 + t * (1050 / 180), (t) => 5_500_000 + t * (432 / 180));
  const r = fairProbability(s, "follower_gain", at(7 * 24 * 60), at(180))!;
  assert.ok(r.p > 0.5 && r.p < 0.9, `p=${r.p}`);
});

test("over/under: far above the line late → near 1; far below → near 0", () => {
  const above = fairProbability(series(55, () => 50_000, () => 0), "peak_viewers", at(60), at(55), { line: 30_000 })!;
  const below = fairProbability(series(55, () => 10_000, () => 0), "peak_viewers", at(60), at(55), { line: 30_000 })!;
  assert.ok(above.p >= 0.95);
  assert.ok(below.p < 0.05);
});

test("probabilities stay valid on odd inputs (zeros, offline channel, flat lines)", () => {
  const cases: ModelPoint[][] = [series(30, () => 0, () => 0), series(30, () => 0, () => 5000), series(30, () => 1, () => 1)];
  for (const s of cases) for (const m of ["peak_viewers", "follower_gain"] as const) {
    const r = fairProbability(s, m, at(60), at(30));
    assert.ok(r && inRange(r.p), `${m} p=${r?.p}`);
  }
});

test("the app's copy of the model is identical to the API's (only the header comment differs)", () => {
  const strip = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
  assert.equal(strip("../../app/src/hypewar/model.ts"), strip("../src/model.ts"));
});

// Peak over/under calibration — measured on 191 channel-hours of our own Twitch readings (67 channels):
// P(peak reaches k × current audience) within 1 h: 1.25× 18%, 1.5× 10%, 2× 6%; within 2 h: 1.25× 30%.
test("peak over/under matches the measured audience data", () => {
  const near = (x: number, want: number, tol: number) => assert.ok(Math.abs(x - want) <= tol, `${x.toFixed(3)} vs ${want}`);
  near(peakOverProbability(10_000, 11_000, 3600, true), 0.47, 0.04);
  near(peakOverProbability(10_000, 12_500, 3600, true), 0.18, 0.04);
  near(peakOverProbability(10_000, 15_000, 3600, true), 0.10, 0.03);
  near(peakOverProbability(10_000, 20_000, 3600, true), 0.06, 0.03);
  near(peakOverProbability(10_000, 12_500, 7200, true), 0.30, 0.06);
});

test("peak over/under: higher line → lower chance; more time → higher; offline counts only later days", () => {
  const day = 86_400;
  assert.ok(peakOverProbability(10_000, 13_000, day, true) > peakOverProbability(10_000, 16_000, day, true));
  assert.ok(peakOverProbability(10_000, 16_000, 7 * day, true) > peakOverProbability(10_000, 16_000, day, true));
  assert.ok(peakOverProbability(10_000, 16_000, 30 * day, true) > peakOverProbability(10_000, 16_000, 7 * day, true));
  assert.equal(peakOverProbability(10_000, 13_000, 3 * 3600, false), 0); // offline, no later stream in the window
  assert.equal(peakOverProbability(0, 13_000, day, false), 0.5); // never seen live: no basis
  // Opening odds of the lines we set (1.25× for a day, 1.6× for a week, 2× for a month) are neither ~0 nor ~1.
  for (const [k, t] of [[1.25, day], [1.6, 7 * day], [2, 30 * day]] as const) {
    const p = peakOverProbability(10_000, 10_000 * k, t, true);
    assert.ok(p > 0.25 && p < 0.8, `${k}× over ${t / day}d → ${p.toFixed(2)}`);
  }
});

test("go-live odds: grow with time left, 1 once live, 0 at the deadline", () => {
  assert.ok(goLiveProbability(6 * 3600, false) < goLiveProbability(24 * 3600, false));
  assert.equal(goLiveProbability(3600, true), 1);
  assert.equal(goLiveProbability(0, false), 0);
});

test("group odds: sum to 1, equal channels split evenly, two channels = head-to-head", () => {
  const end = 3_600_000, now = 1_800_000;
  const mk = (v: (k: number) => number) => Array.from({ length: 30 }, (_, k) => ({ t: k * 60_000, v: v(k) }));
  const even = groupProbabilities([mk(() => 1000), mk(() => 1000), mk(() => 1000)], end, now);
  assert.ok(Math.abs(even.reduce((s, x) => s + x, 0) - 1) < 1e-9);
  for (const p of even) assert.ok(Math.abs(p - 1 / 3) < 1e-6);
  const skew = groupProbabilities([mk((k) => 1000 + 30 * k), mk(() => 1000), mk(() => 900)], end, now);
  assert.ok(skew[0] > skew[1] && skew[1] > skew[2]);
  const two = groupProbabilities([mk((k) => 1000 + 10 * k), mk(() => 1100)], end, now);
  const h2h = fairProbability(mk((k) => 1000 + 10 * k).map((p, i) => ({ t: p.t, a: p.v, b: 1100 })), "peak_viewers", end, now)!.p;
  assert.ok(Math.abs(two[0] - h2h / (h2h + (1 - h2h))) < 1e-9);
});

test("over/under: absurd lines fall toward 0", () => {
  const p10 = peakOverProbability(1000, 10_000, 6 * 3600, true);
  const p100 = peakOverProbability(1000, 100_000, 6 * 3600, true);
  assert.ok(p10 < 0.03 && p100 < p10, `10× ${p10}, 100× ${p100}`);
  assert.ok(Math.abs(peakOverProbability(1000, 2000, 3600, true) - 0.06) < 0.02); // fitted point unchanged
});

test("group odds: a peak in a minute the rival missed still counts; empty legs stay neutral; settled = one-hot", () => {
  const A = [{ t: 0, v: 1000 }, { t: 60_000, v: 5000 }, { t: 120_000, v: 1000 }];
  const B = [{ t: 0, v: 2000 }, { t: 120_000, v: 2000 }];
  assert.ok(groupProbabilities([A, B], 3_600_000, 180_000)[0] > 0.5);
  const g = groupProbabilities([[{ t: 0, v: 3000 }], [{ t: 0, v: 1000 }], []], 3_600_000, 60_000);
  assert.ok(Math.abs(g[2] - 1 / 3) < 1e-9 && g[0] > g[1]);
  assert.deepEqual(groupProbabilities([[{ t: 0, v: 30 }], [{ t: 0, v: 20 }], [{ t: 0, v: 10 }]], 1000, 2000), [1, 0, 0]);
});

// --- Recalibration of 9 Dec 2026 (stale opening odds: 27 of 60 open battles ≥30 points off) ---

test("head-to-head peaks: a rival who hasn't streamed yet keeps a real chance (not 2%)", () => {
  // 24 h battle, 60 min in: A live at 5,000, B never live yet.
  const s = series(60, () => 5_000, () => 0);
  const p = fairProbability(s, "peak_viewers", at(24 * 60), at(60))!.p;
  assert.ok(p <= 0.75, `A should not be a near-lock while B can still go live (got ${p.toFixed(3)})`);
  assert.ok(p >= 0.6, `A is still the favourite (got ${p.toFixed(3)})`);
  // Once both have streamed, a big gap is decisive again.
  const both = series(60, () => 5_000, () => 300);
  assert.ok(fairProbability(both, "peak_viewers", at(24 * 60), at(60))!.p >= 0.95);
});

test("over/under: a far line over many days opens near even, not at the 80% cap", () => {
  // RATIRL-like: live at 2,851, line 5,500, 30 days left — the old model said ~0.82.
  const p = peakOverProbability(2_851, 5_500, 30 * 86_400, true);
  assert.ok(p > 0.3 && p < 0.6, `got ${p.toFixed(3)}`);
  // Within one stream nothing changed: a close line is still likely, a far one unlikely.
  assert.ok(peakOverProbability(1_000, 1_050, 3 * 3600, true) > 0.5);
  assert.ok(peakOverProbability(1_000, 3_000, 3 * 3600, true) < 0.1);
});

test("follower gain: a steady lead over days is trusted (Clix vs SypherPK, 2.5 days in, 2.5 left)", () => {
  // 60 readings over 2.5 days: A gains ~2,400/day, B ~4,650/day, small noise.
  const n = 60, span = 2.5 * 86_400_000;
  const s: ModelPoint[] = Array.from({ length: n + 1 }, (_, i) => ({ t: T0 + (i * span) / n, a: 8_775_000 + Math.round(6_085 * i / n) + (i % 3) * 7, b: 7_269_000 + Math.round(11_642 * i / n) + (i % 2) * 9 }));
  const p = fairProbability(s, "follower_gain", T0 + 2 * span, T0 + span)!.p;
  // Old model: 0.42 (its σ floor allowed ~40k-follower swings over 2.5 days). Recalibrated: ~0.32, the backtest's value.
  assert.ok(p < 0.36, `SypherPK leads by ~5,600 and gains faster: A should be the outsider (got ${p.toFixed(3)})`);
});
