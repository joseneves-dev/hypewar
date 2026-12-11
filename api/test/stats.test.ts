import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregate, dueMarkets, type MarketState } from "../src/statsCore.ts";

const NOW = 10_000_000_000;
const st = (o: Partial<MarketState>): MarketState => ({ newestSig: "s1", stateHash: "h", sweptAt: NOW - 60_000, ...o });

test("stats: only markets whose accounts changed are listed (plus new ones)", () => {
  const state = new Map<string, MarketState>([["A", st({})], ["B", st({})], ["C", st({ stateHash: "old" })]]);
  const { changed, sweep } = dueMarkets([{ pda: "A", hash: "h" }, { pda: "B", hash: "h" }, { pda: "C", hash: "new" }, { pda: "D", hash: "h" }], state, NOW);
  assert.deepEqual(changed.sort(), ["C", "D"]); // C changed, D never listed
  assert.deepEqual(sweep, []); // A and B were swept a minute ago
});

test("stats: unreadable account (null hash) is listed, never skipped", () => {
  const { changed } = dueMarkets([{ pda: "A", hash: null }], new Map([["A", st({})]]), NOW);
  assert.deepEqual(changed, ["A"]);
});

test("stats: safety sweep re-lists the oldest unchanged markets, a share per pass, so every market is re-listed within the hour", () => {
  const markets = Array.from({ length: 24 }, (_, i) => ({ pda: `M${i}`, hash: "h" }));
  const state = new Map(markets.map((m, i) => [m.pda, st({ sweptAt: NOW - 3_600_000 - i * 1000 })] as const));
  const { changed, sweep } = dueMarkets(markets, state, NOW);
  assert.deepEqual(changed, []);
  assert.deepEqual(sweep, ["M23", "M22"]); // ceil(24 / 12) = 2 per pass, oldest first
  // 12 passes (one hour at 5 min) cover every market
  const seen = new Set<string>();
  const s2 = new Map(state);
  for (let pass = 0; pass < 12; pass++) {
    for (const p of dueMarkets(markets, s2, NOW).sweep) { seen.add(p); s2.set(p, st({ sweptAt: NOW })); }
  }
  assert.equal(seen.size, 24);
});

test("stats: bets, sales and claims are counted; the resolver (LP) is excluded from users but its flows are tracked", () => {
  const end = 1_000_000; // trading end (ms) for market X
  const per = aggregate([
    { market: "X", signer: "alice", d: -5, dRes: 0.05, blockTime: 100 }, // bet $5 (creator fee to the resolver)
    { market: "X", signer: "bob", d: -10, dRes: 0.1, blockTime: 200 }, // bet $10
    { market: "X", signer: "alice", d: 3, dRes: 0, blockTime: 300 }, // sold back before the end
    { market: "X", signer: "bob", d: 18, dRes: 0, blockTime: 2_000 }, // claim after the end
    { market: "X", signer: "RES", d: -25, dRes: -25, blockTime: 50 }, // market creation: LP deposit
    { market: "X", signer: "RES", d: 7, dRes: 7, blockTime: 2_100 }, // LP recovery
    { market: "X", signer: null, d: 0, dRes: 0, blockTime: 2_200 }, // nothing for us
  ], () => end, "RES").get("X")!;
  assert.equal(per.trades, 3);
  assert.equal(per.volume, 15); // money bet: a sale back is a trade but not more volume (no double count of a round trip)
  assert.equal(per.claims, 1);
  assert.equal(per.paidOut, 18);
  assert.deepEqual([...per.wallets].sort(), ["alice", "bob"]);
  assert.ok(Math.abs(per.lpIn - 25) < 1e-9 && Math.abs(per.lpOut - 7.15) < 1e-9);
});

test("stats: one transaction touching two markets counts in each (e.g. a group resolve)", () => {
  const per = aggregate([
    { market: "L1", signer: "RES", d: 0, dRes: 0, blockTime: 1 },
    { market: "L2", signer: "RES", d: 0, dRes: 0, blockTime: 1 },
  ], () => 0, "RES");
  assert.ok(per.has("L1") && per.has("L2"));
});

test("a creator's own transactions on their battle are LP flows, not trades", async () => {
  const { aggregate } = await import("../src/statsCore.ts");
  const end = Date.now() + 3_600_000;
  const per = aggregate([
    { market: "M", signer: "CREATOR", d: -50, dRes: 0, blockTime: Date.now() / 1000 }, // opening deposit
    { market: "M", signer: "FAN", d: -10, dRes: 0, blockTime: Date.now() / 1000 },
  ], () => end, "HOUSE", (m) => (m === "M" ? "CREATOR" : null));
  assert.equal(per.get("M")!.trades, 1);
  assert.equal(per.get("M")!.volume, 10);
  assert.deepEqual([...per.get("M")!.wallets], ["FAN"]);
});
