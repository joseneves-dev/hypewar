import { test } from "node:test";
import assert from "node:assert/strict";
import { capitalPhi, estimateSwapOutput } from "@pm-amm/sdk/math";
import { SWAP_FEE, poolNow, repriceTrade, type PoolState } from "../src/repriceCore.ts";

// A ~100 mUSDC pool opened at 50/50, half-way through, last accrued near the start.
const END = 100_000, NOW = 50_000;
const L0 = 250e6 / Math.sqrt(END);
const lLast = L0 * Math.sqrt(END - 1000);
const at = (u: number): PoolState => {
  const g = u * capitalPhi(u) + Math.exp(-u * u / 2) / Math.sqrt(2 * Math.PI);
  return { reserveYes: lLast * (g - u), reserveNo: lLast * g, lZero: L0, endSec: END, lastAccrualSec: 1000 };
};
/** Price after actually running the trade through the SDK's own swap simulation. */
function simulate(s: PoolState, t: NonNullable<ReturnType<typeof repriceTrade>>) {
  const p = poolNow(s, NOW)!;
  return estimateSwapOutput(s.reserveYes * p.scale, s.reserveNo * p.scale, p.lNow, t.amount * (1 - SWAP_FEE), t.direction === "usdcToYes" ? "yes" : "no");
}

test("buys YES to lift a stale 50/50 to the estimate", () => {
  const s = at(0);
  const t = repriceTrade(s, NOW, 0.7, { minGap: 0.1, budget: 1e12 })!;
  assert.equal(t.direction, "usdcToYes");
  assert.ok(Math.abs(t.priceBefore - 0.5) < 1e-6);
  assert.ok(Math.abs(simulate(s, t).priceAfter - 0.7) < 0.002);
  assert.ok(simulate(s, t).output >= t.minOutput);
});

test("buys NO to bring an overpriced YES down", () => {
  const s = at(0.8); // ~79%
  const t = repriceTrade(s, NOW, 0.4, { minGap: 0.1, budget: 1e12 })!;
  assert.equal(t.direction, "usdcToNo");
  assert.ok(Math.abs(simulate(s, t).priceAfter - 0.4) < 0.002);
});

test("leaves a price within the gap alone", () => {
  assert.equal(repriceTrade(at(0), NOW, 0.58, { minGap: 0.1, budget: 1e12 }), null);
});

test("a capped budget moves the price only part of the way", () => {
  const s = at(0);
  const t = repriceTrade(s, NOW, 0.98, { minGap: 0.1, budget: 20e6 })!;
  assert.equal(t.capped, true);
  assert.equal(t.amount, 20e6);
  const after = simulate(s, t).priceAfter;
  assert.ok(after > 0.5 && after < 0.98);
  assert.ok(Math.abs(after - t.priceAfter) < 0.002);
});

test("no trade on an empty or ended pool", () => {
  assert.equal(repriceTrade({ ...at(0), lZero: 0 }, NOW, 0.8, { minGap: 0.1, budget: 1e12 }), null);
  assert.equal(repriceTrade(at(0), END, 0.8, { minGap: 0.1, budget: 1e12 }), null);
});
