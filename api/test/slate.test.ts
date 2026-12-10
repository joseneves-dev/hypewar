// Daily slate: which UTC day is due, and which live channels make fair head-to-heads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fundsOk, pairChannels, slateDay, type LiveChannel } from "../src/slateCore.ts";

const ch = (login: string, viewers: number, id = login): LiveChannel => ({ id, login, viewers });
const opts = { minViewers: 1000, maxRatio: 1.5, exclude: new Set<string>() };

test("slate day: null before the hour, the UTC date from the hour to midnight", () => {
  assert.equal(slateDay(Date.parse("2026-12-10T17:59:59Z"), 18), null);
  assert.equal(slateDay(Date.parse("2026-12-10T18:00:00Z"), 18), "2026-12-10");
  assert.equal(slateDay(Date.parse("2026-12-10T23:59:59Z"), 18), "2026-12-10");
  assert.equal(slateDay(Date.parse("2026-12-11T00:30:00Z"), 18), null); // next day, before its hour
  assert.equal(slateDay(Date.parse("2026-12-11T00:30:00Z"), 0), "2026-12-11");
});

test("pairing: neighbours by audience, biggest first, each channel once", () => {
  const pairs = pairChannels([ch("a", 50_000), ch("b", 40_000), ch("c", 30_000), ch("d", 25_000), ch("e", 20_000)], opts);
  assert.deepEqual(pairs.map(([x, y]) => `${x.login}-${y.login}`), ["a-b", "c-d"]);
});

test("pairing: a channel with no similar neighbour is skipped, not forced", () => {
  // 100k has nobody within 1.5×; 20k vs 15k is fine.
  const pairs = pairChannels([ch("big", 100_000), ch("x", 20_000), ch("y", 15_000)], opts);
  assert.deepEqual(pairs.map(([x, y]) => `${x.login}-${y.login}`), ["x-y"]);
  assert.deepEqual(pairChannels([ch("p", 10_000), ch("q", 5_000)], opts), []);
});

test("pairing: busy channels (by id or login, any case) and small ones are left out; input order doesn't matter", () => {
  const exclude = new Set(["22", "carol"]);
  const pairs = pairChannels([ch("dave", 9_000, "44"), ch("Carol", 11_000, "33"), ch("bob", 10_000, "22"), ch("erin", 8_000, "55"), ch("tiny", 900, "66")], { ...opts, exclude });
  assert.deepEqual(pairs.map(([x, y]) => `${x.login}-${y.login}`), ["dave-erin"]);
});

test("pairing: a channel listed twice is paired at most once", () => {
  const pairs = pairChannels([ch("a", 10_000), ch("a", 10_000), ch("b", 9_000)], opts);
  assert.deepEqual(pairs.map(([x, y]) => `${x.login}-${y.login}`), ["a-b"]);
});

test("funds: liquidity + 5 mUSDC and 0.9 SOL needed", () => {
  assert.equal(fundsOk({ usdc: 105, sol: 0.9 }, 100), true);
  assert.equal(fundsOk({ usdc: 104.9, sol: 5 }, 100), false);
  assert.equal(fundsOk({ usdc: 1000, sol: 0.89 }, 100), false);
});
