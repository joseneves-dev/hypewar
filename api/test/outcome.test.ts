import { test } from "node:test";
import assert from "node:assert/strict";
import { END_GRACE_MS, classifyTx, decideGroup, decideOutcome, endReadingLate, isNothingToClaim, isPmAmmResolve, needsLpPull, lineOf, tradingEndOf, type Reading } from "../src/outcome.ts";

const T0 = Date.UTC(2026, 11, 5, 20, 0);
const min = (n: number) => new Date(T0 + n * 60_000);
const GAP = 10 * 60_000;
const battle = (metric: string, minutes = 60) => ({ kind: "battle", metric, rule: null, start_ts: min(0), end_ts: min(minutes) });
const ou = (metric: string, line: number, minutes = 60) => ({ kind: "over_under", metric, rule: { threshold: line }, start_ts: min(0), end_ts: min(minutes) });
/** Readings every `step` minutes from 0 to `to`, values from fa(t) / fb(t). */
function readings(to: number, fa: (t: number) => number, fb?: (t: number) => number, step = 1): Reading[] {
  const out: Reading[] = [];
  for (let t = 0; t <= to; t += step) {
    out.push({ side: "a", value: fa(t), taken_at: min(t) });
    if (fb) out.push({ side: "b", value: fb(t), taken_at: min(t) });
  }
  return out;
}

test("peak viewers: highest reading per side wins, not the last one", () => {
  // A peaks at 9,000 mid-battle then drops; B ends higher than A's last reading but never beats 9,000.
  const r = decideOutcome(battle("peak_viewers"), readings(60, (t) => (t === 30 ? 9000 : 5000), () => 8000), GAP);
  assert.equal(r.a, 9000);
  assert.equal(r.b, 8000);
  assert.equal(r.outcome, "yes");
  assert.equal(r.flagged, false);
});

test("follower gain: last − first, not the bigger total", () => {
  // A has 1M followers but gains 100; B has 10K and gains 500 → B wins.
  const r = decideOutcome(battle("follower_gain"), readings(60, (t) => 1_000_000 + t * (100 / 60), (t) => 10_000 + t * (500 / 60)), GAP);
  assert.equal(Math.round(r.a!), 100);
  assert.equal(Math.round(r.b!), 500);
  assert.equal(r.outcome, "no");
});

test("a tie is never auto-settled (goes to review)", () => {
  const r = decideOutcome(battle("peak_viewers"), readings(60, () => 7000, () => 7000), GAP);
  assert.equal(r.flagged, true);
});

test("missing data for one side goes to review", () => {
  const r = decideOutcome(battle("peak_viewers"), readings(60, () => 7000), GAP);
  assert.equal(r.b, null);
  assert.equal(r.flagged, true);
});

test("readings after end + 2 min grace do not count", () => {
  const rows = readings(60, () => 5000, () => 6000);
  rows.push({ side: "a", value: 99_999, taken_at: new Date(min(60).getTime() + END_GRACE_MS + 1000) });
  const r = decideOutcome(battle("peak_viewers"), rows, GAP);
  assert.equal(r.a, 5000);
  assert.equal(r.outcome, "no");
  // ...but one inside the grace window does
  rows.push({ side: "a", value: 7000, taken_at: new Date(min(60).getTime() + 60_000) });
  assert.equal(decideOutcome(battle("peak_viewers"), rows, GAP).outcome, "yes");
});

test("over/under: strictly above the line is Over; exactly on the line is Under (the question says over), not a tie", () => {
  assert.equal(decideOutcome(ou("peak_viewers", 30_000), readings(60, () => 30_001), GAP).outcome, "yes");
  assert.equal(decideOutcome(ou("peak_viewers", 30_000), readings(60, () => 29_999), GAP).outcome, "no");
  const onLine = decideOutcome(ou("peak_viewers", 30_000), readings(60, () => 30_000), GAP);
  assert.equal(onLine.outcome, "no");
  assert.equal(onLine.flagged, false);
  const followersOnLine = decideOutcome(ou("follower_gain", 600), readings(60, (t) => 2_000_000 + t * 10), GAP); // +600
  assert.equal(followersOnLine.outcome, "no");
  assert.equal(followersOnLine.flagged, false);
  // A head-to-head tie still goes to review (pm-AMM can only pay one side).
  assert.equal(decideOutcome(battle("peak_viewers"), readings(60, () => 500, () => 500), GAP).flagged, true);
});

test("over/under follower gain compares the gain (not the total) with the line", () => {
  const r = decideOutcome(ou("follower_gain", 500), readings(60, (t) => 2_000_000 + t * 10), GAP); // +600
  assert.equal(r.a, 600);
  assert.equal(r.outcome, "yes");
});

test("peak battle: a gap longer than the limit goes to review", () => {
  const rows = readings(60, () => 5000, () => 6000).filter((r) => r.taken_at < min(20) || r.taken_at > min(35));
  const r = decideOutcome(battle("peak_viewers"), rows, GAP);
  assert.equal(r.gappy, true);
  assert.equal(r.flagged, true);
  assert.ok(r.gapMin >= 15);
});

test("peak over/under already above the line is never flagged for gaps (YES is certain)", () => {
  const rows = readings(60, (t) => (t === 5 ? 40_000 : 10_000)).filter((r) => r.taken_at < min(10) || r.taken_at > min(50));
  const r = decideOutcome(ou("peak_viewers", 32_000), rows, GAP);
  assert.equal(r.outcome, "yes");
  assert.equal(r.flagged, false);
});

test("follower gain ignores mid-battle gaps but flags a late first reading", () => {
  const mid = readings(60, (t) => 1000 + t, (t) => 1000 + 2 * t).filter((r) => r.taken_at < min(10) || r.taken_at > min(40));
  assert.equal(decideOutcome(battle("follower_gain"), mid, GAP).flagged, false);
  const late = readings(60, (t) => 1000 + t, (t) => 1000 + 2 * t).filter((r) => r.taken_at >= min(30));
  const r = decideOutcome(battle("follower_gain"), late, GAP);
  assert.equal(r.gappy, true);
  assert.equal(r.flagged, true);
});

test("readings arriving out of order are sorted before scoring", () => {
  const rows = readings(60, (t) => 1000 + t * 10, (t) => 1000 + t * 5).reverse();
  const r = decideOutcome(battle("follower_gain"), rows, GAP);
  assert.equal(r.a, 600);
  assert.equal(r.b, 300);
  assert.equal(r.outcome, "yes");
});

test("lineOf only applies to over/under markets", () => {
  assert.equal(lineOf({ kind: "over_under", rule: { threshold: 5 } }), 5);
  assert.equal(lineOf({ kind: "battle", rule: { threshold: 5 } }), undefined);
  assert.equal(lineOf({ kind: "over_under", rule: null }), undefined);
});

test("trading ends at 90% of the battle, but never before 5 minutes", () => {
  assert.equal(tradingEndOf({ start_ts: min(0), end_ts: min(100) }), min(90).getTime());
  assert.equal(tradingEndOf({ start_ts: min(0), end_ts: min(3) }), min(5).getTime());
});

test("stats: spend = bet, receive while open = sale, receive after trading end = claim", () => {
  const end = min(54).getTime();
  assert.equal(classifyTx(-25, min(10).getTime() / 1000, end), "bet");
  assert.equal(classifyTx(12, min(20).getTime() / 1000, end), "sale");
  assert.equal(classifyTx(34.78, min(70).getTime() / 1000, end), "claim");
  assert.equal(classifyTx(0, min(70).getTime() / 1000, end), "none");
});

// ── Go-live: value = stream start time (unix s) or 0 offline.
const goLive = { kind: "go_live", metric: "goes_live", rule: { type: "go_live" } as never, start_ts: new Date("2026-12-05T12:00:00Z"), end_ts: new Date("2026-12-05T20:00:00Z") };
const rd = (iso: string, startedIso: string | null) => ({ side: "a" as const, value: startedIso ? Math.floor(new Date(startedIso).getTime() / 1000) : 0, taken_at: new Date(iso) });
const every = (fromIso: string, toIso: string, startedIso: string | null) => {
  const out = []; for (let t = new Date(fromIso).getTime(); t <= new Date(toIso).getTime(); t += 60_000) out.push(rd(new Date(t).toISOString(), startedIso && t >= new Date(startedIso).getTime() ? startedIso : null)); return out;
};

test("go-live: a stream that started before the deadline → YES (even if first seen just after it)", () => {
  const rows = [...every("2026-12-05T12:00:00Z", "2026-12-05T19:59:00Z", null), rd("2026-12-05T20:00:40Z", "2026-12-05T19:59:30Z")];
  const r = decideOutcome(goLive, rows, 10 * 60_000);
  assert.equal(r.outcome, "yes");
  assert.equal(r.flagged, false);
});

test("go-live: a stream that started after the deadline → NO", () => {
  const rows = [...every("2026-12-05T12:00:00Z", "2026-12-05T20:00:00Z", null), rd("2026-12-05T20:01:00Z", "2026-12-05T20:00:30Z")];
  const r = decideOutcome(goLive, rows, 10 * 60_000);
  assert.equal(r.outcome, "no");
  assert.equal(r.flagged, false);
});

test("go-live: stayed offline but readings have a long gap → review (a short stream could be hidden)", () => {
  const rows = [...every("2026-12-05T12:00:00Z", "2026-12-05T15:00:00Z", null), ...every("2026-12-05T17:00:00Z", "2026-12-05T20:00:00Z", null)];
  const r = decideOutcome(goLive, rows, 10 * 60_000);
  assert.equal(r.outcome, "no");
  assert.equal(r.flagged, true);
});

test("go-live: went live during a gap is still YES (started_at is before the deadline)", () => {
  const rows = [...every("2026-12-05T12:00:00Z", "2026-12-05T15:00:00Z", null), rd("2026-12-05T17:00:00Z", "2026-12-05T16:00:00Z")];
  const r = decideOutcome(goLive, rows, 10 * 60_000);
  assert.equal(r.outcome, "yes");
  assert.equal(r.flagged, false);
});

// ── Who peaks highest
const grp = { start_ts: new Date("2026-12-05T20:00:00Z"), end_ts: new Date("2026-12-05T21:00:00Z") };
const legRows = (vals: number[], gapAt = -1) => vals.flatMap((v, i) => (i === gapAt ? [] : [{ side: "a" as const, value: v, taken_at: new Date(grp.start_ts.getTime() + (i + 1) * 5 * 60_000) }]));
test("group: the single highest peak wins", () => {
  const r = decideGroup(grp, [legRows([10, 50, 20]), legRows([30, 40, 45]), legRows([5, 5, 60])], 15 * 60_000);
  assert.deepEqual(r.peaks, [50, 45, 60]);
  assert.equal(r.winner, 2);
  assert.equal(r.reason, null);
});
test("group: a tie at the top goes to review", () => {
  const r = decideGroup(grp, [legRows([60]), legRows([60]), legRows([10])], 15 * 60_000);
  assert.equal(r.winner, null);
  assert.equal(r.reason, "tie at the top");
});
test("group: a gap in a losing leg goes to review, a gap in the winner does not", () => {
  const twelve = Array.from({ length: 12 }, (_, i) => i);
  const loserGap = decideGroup(grp, [legRows(twelve.map(() => 100)), legRows(twelve.map(() => 50), -1).filter((_, i) => i < 2 || i > 6)], 15 * 60_000);
  assert.match(String(loserGap.reason), /gap .* leg 2/);
  const winnerGap = decideGroup(grp, [legRows(twelve.map(() => 100)).filter((_, i) => i < 2 || i > 6), legRows(twelve.map(() => 50))], 15 * 60_000);
  assert.equal(winnerGap.winner, 0);
  assert.equal(winnerGap.reason, null);
});

test("go-live: a stream that began before the market opened goes to review", () => {
  const rows = every("2026-12-05T12:00:00Z", "2026-12-05T12:10:00Z", "2026-12-05T11:59:00Z");
  const r = decideOutcome(goLive, rows, 10 * 60_000);
  assert.equal(r.flagged, true);
});

test("resolve proof: only the pm-AMM program's own ResolveMarket/ResolveGroupLeg counts", () => {
  const PM = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
  const ok = [`Program ComputeBudget111111111111111111111111111111 invoke [1]`, `Program ComputeBudget111111111111111111111111111111 success`,
    `Program ${PM} invoke [1]`, "Program log: Instruction: ResolveMarket", `Program ${PM} success`];
  assert.equal(isPmAmmResolve(ok, PM), true);
  assert.equal(isPmAmmResolve([`Program ${PM} invoke [1]`, "Program log: Instruction: ResolveGroupLeg"], PM), true);
  // Another program logging the same words, with our market merely listed in its accounts:
  assert.equal(isPmAmmResolve(["Program Fake111111111111111111111111111111111111 invoke [1]", "Program log: Instruction: ResolveMarket"], PM), false);
  // pm-AMM in the tx, but doing something else; the resolve line comes from another program:
  assert.equal(isPmAmmResolve([`Program ${PM} invoke [1]`, "Program log: Instruction: Buy", `Program ${PM} success`,
    "Program Fake111111111111111111111111111111111111 invoke [1]", "Program log: Instruction: ResolveMarket"], PM), false);
  assert.equal(isPmAmmResolve([`Program ${PM} invoke [1]`, "Program log: Instruction: ResolveGroup"], PM), false); // group header, not a leg
  assert.equal(isPmAmmResolve(null, PM), false);
});

test("end reading: on time up to the 2-min window plus 1 min of slack; go-live is due after its grace period", () => {
  const end = new Date("2026-12-05T23:00:00Z");
  const at = (s: number) => end.getTime() + s * 1000;
  // go-live: reads until +120 s, then the end reading
  assert.equal(endReadingLate({ kind: "go_live", end_ts: end }, at(126)), false); // the 23:02:06 case that went to review
  assert.equal(endReadingLate({ kind: "go_live", end_ts: end }, at(299)), false);
  assert.equal(endReadingLate({ kind: "go_live", end_ts: end }, at(301)), true);
  // head-to-head / over-under: due at the deadline
  assert.equal(endReadingLate({ kind: "live_battle", end_ts: end }, at(119)), false);
  assert.equal(endReadingLate({ kind: "over_under", end_ts: end }, at(130)), false); // slow tick: still counts
  assert.equal(endReadingLate({ kind: "over_under", end_ts: end }, at(179)), false);
  assert.equal(endReadingLate({ kind: "over_under", end_ts: end }, at(181)), true);
});

test("a tick that starts on time but reaches the battle minutes later: that end reading does not count", () => {
  // A led all battle; B spikes after the end (a raid). The end reading is taken 6 min after the end (the 6th battle
  // of a cluster in a slow tick): it must not decide the battle, and the worker sends it to review.
  const rows = [...readings(60, () => 5000, () => 4000),
    { side: "a" as const, value: 5000, taken_at: min(66) }, { side: "b" as const, value: 12000, taken_at: min(66) }];
  const r = decideOutcome(battle("peak_viewers"), rows, GAP, min(66).getTime());
  assert.equal(r.outcome, "yes"); // decided on the readings inside the window only
  assert.equal(r.b, 4000);
  assert.equal(endReadingLate(battle("peak_viewers"), min(66).getTime()), true);
  // Groups: same cap.
  const legs = [legRows([10, 50]), [...legRows([30, 40]), { side: "a" as const, value: 90, taken_at: new Date(grp.end_ts.getTime() + 6 * 60_000) }]];
  assert.equal(decideGroup(grp, legs, 15 * 60_000, grp.end_ts.getTime() + 6 * 60_000).winner, 0);
});

test("liquidity is pulled only from markets decided while their on-chain trading is still open", () => {
  const start = new Date("2026-12-05T12:00:00Z");
  const end = new Date("2026-12-06T12:00:00Z"); // 24 h window → on-chain trading ends at 09:36 next day (90 %)
  const at = (iso: string) => new Date(iso).getTime();
  const m = (status: string, kind = "over_under") => ({ kind, status, start_ts: start, end_ts: end });
  assert.equal(needsLpPull(m("proposed"), at("2026-12-05T18:00:00Z")), true); // line crossed early
  assert.equal(needsLpPull(m("review"), at("2026-12-05T18:00:00Z")), true);
  assert.equal(needsLpPull(m("open"), at("2026-12-05T18:00:00Z")), false); // still undecided
  assert.equal(needsLpPull(m("proposed"), at("2026-12-06T09:35:30Z")), false); // trading ends within a minute
  assert.equal(needsLpPull(m("proposed"), at("2026-12-06T12:01:00Z")), false); // normal end: settlement recovers it
  assert.equal(needsLpPull(m("proposed", "group_leg"), at("2026-12-05T18:00:00Z")), false);
});

test("LP recovery: only the program's 'nothing here' answers mean nothing to claim; everything else is retried", () => {
  // NoResidualsToClaim (6011 = 0x177b) and InsufficientBalance (6006 = 0x1776, no winning tokens), in both formats.
  assert.equal(isNothingToClaim("Simulation failed. \nMessage: Transaction simulation failed: Error processing Instruction 1: custom program error: 0x177b. \nLogs: [...]"), true);
  assert.equal(isNothingToClaim("Simulation failed. \nMessage: Transaction simulation failed: Error processing Instruction 2: custom program error: 0x1776. \nLogs: [...]"), true);
  assert.equal(isNothingToClaim("AnchorError occurred. Error Code: NoResidualsToClaim. Error Number: 6011. Error Message: No residuals to claim."), true);
  assert.equal(isNothingToClaim("AnchorError occurred. Error Code: InsufficientBalance. Error Number: 6006. Error Message: Insufficient user token balance."), true);
  assert.equal(isNothingToClaim("AnchorError caused by account: lp_position. Error Code: AccountNotInitialized."), true);
  // Other refusals keep the house's money claimable: an RPC node that hasn't seen the resolve yet (MarketNotResolved,
  // 0x1771), an empty vault (InsufficientVault, 0x177f), MathOverflow (6010).
  assert.equal(isNothingToClaim("Transaction simulation failed: Error processing Instruction 1: custom program error: 0x1771."), false);
  assert.equal(isNothingToClaim("Transaction simulation failed: Error processing Instruction 1: custom program error: 0x177f."), false);
  assert.equal(isNothingToClaim("AnchorError occurred. Error Code: MathOverflow. Error Number: 6010. Error Message: Math overflow."), false);
  // An expired blockhash on a lagging RPC and a resolver without SOL for fees are transient: retry next tick.
  assert.equal(isNothingToClaim("Simulation failed. \nMessage: Transaction simulation failed: Blockhash not found. \n"), false);
  assert.equal(isNothingToClaim("Simulation failed. \nMessage: Transaction simulation failed: Attempt to debit an account but found no record of a prior credit. \n"), false);
  assert.equal(isNothingToClaim("claim residuals timed out"), false);
});

// ── The end reading counts even when it lands just past the 2-minute window (a slow tick, not a down API).
test("end reading just past the window: counted when passed as the end reading, ignored otherwise", () => {
  // Followers: B leads until the end reading, taken at end + 2 min 10 s, where A pulls ahead.
  const rows = [...readings(60, (t) => 1000 + t, (t) => 1000 + 2 * t),
    { side: "a" as const, value: 1300, taken_at: new Date(min(60).getTime() + 130_000) },
    { side: "b" as const, value: 1125, taken_at: new Date(min(60).getTime() + 130_000) }];
  const endAt = min(60).getTime() + 130_000;
  assert.equal(decideOutcome(battle("follower_gain"), rows, GAP).outcome, "no"); // old rule: decided on the reading before
  const r = decideOutcome(battle("follower_gain"), rows, GAP, endAt);
  assert.equal(r.outcome, "yes");
  assert.equal(r.last("a"), 1300);
});

test("go-live: the after-grace end reading counts (a stream that started before the deadline shows up only there)", () => {
  const rows = [...every("2026-12-05T12:00:00Z", "2026-12-05T20:02:00Z", null), rd("2026-12-05T20:02:05Z", "2026-12-05T19:59:50Z")];
  assert.equal(decideOutcome(goLive, rows, 10 * 60_000).outcome, "no");
  const r = decideOutcome(goLive, rows, 10 * 60_000, new Date("2026-12-05T20:02:05Z").getTime());
  assert.equal(r.outcome, "yes");
  assert.equal(r.flagged, false);
});

test("who peaks highest: a leg's end reading just past the window counts", () => {
  const late = new Date(grp.end_ts.getTime() + END_GRACE_MS + 5_000);
  const legs = [legRows([10, 50]), [...legRows([30, 40]), { side: "a" as const, value: 70, taken_at: late }]];
  assert.equal(decideGroup(grp, legs, 15 * 60_000).winner, 0);
  assert.equal(decideGroup(grp, legs, 15 * 60_000, late.getTime()).winner, 1);
});

test("looksDecided: closes picks only when the estimate is ≥ 95% either way, on open 1v1/over-under battles with trading left", async () => {
  const { looksDecided } = await import("../src/outcome.ts");
  const now = Date.UTC(2026, 11, 9, 12, 0);
  const m = { kind: "live_battle", status: "open", start_ts: new Date(now - 3600_000), end_ts: new Date(now + 3 * 3600_000) };
  assert.equal(looksDecided(m, 0.97, now), true);
  assert.equal(looksDecided(m, 0.03, now), true);
  assert.equal(looksDecided(m, 0.9, now), false);
  assert.equal(looksDecided(m, null, now), false);
  assert.equal(looksDecided({ ...m, kind: "group_leg" }, 0.99, now), false);
  assert.equal(looksDecided({ ...m, kind: "go_live" }, 0.99, now), false);
  assert.equal(looksDecided({ ...m, status: "proposed" }, 0.99, now), false);
  // Trading already over (last 10% of the battle): nothing to protect.
  assert.equal(looksDecided({ ...m, end_ts: new Date(now + 60_000) }, 0.99, now), false);
});
