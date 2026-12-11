// Faucet limits: mUSDC once an hour per wallet, SOL top-ups when a guest wallet runs dry, network and daily limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIMITS, SOL_DRIP, SOL_TOPUP_BELOW, planClaim, type FaucetCounts } from "../src/faucetRules.ts";

const none: FaucetCounts = { walletMusdcHour: 0, walletSolDay: 0, ipHour: 0, ipDay: 0, claimsDay: 0 };
const plan = (c: Partial<FaucetCounts>, hasIp = true) => planClaim({ ...none, ...c }, hasIp);

test("first claim: mUSDC, and SOL if the wallet has under one drip", () => {
  assert.deepEqual(plan({}), { ok: true, musdc: true, solBelow: SOL_DRIP });
});

test("claimed in the last hour: SOL-only top-up, and only for a wallet that is nearly out", () => {
  assert.deepEqual(plan({ walletMusdcHour: 1, walletSolDay: 1 }), { ok: true, musdc: false, solBelow: SOL_TOPUP_BELOW });
  assert.ok(SOL_TOPUP_BELOW < SOL_DRIP);
});

test("SOL drips per wallet per day are capped", () => {
  const r = plan({ walletMusdcHour: 1, walletSolDay: LIMITS.solDripsPerWalletDay });
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /already claimed/);
});

test("network limits count every attempt (failed ones too), per hour and per day", () => {
  assert.equal(plan({ ipHour: LIMITS.perIpPerHour - 1, ipDay: LIMITS.perIpPerHour - 1 }).ok, true);
  assert.equal(plan({ ipHour: LIMITS.perIpPerHour, ipDay: LIMITS.perIpPerHour }).ok, false);
  // spread over the day: 4 an hour stays under the hourly limit but hits the daily one
  const r = plan({ ipHour: 4, ipDay: LIMITS.perIpPerDay });
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /your network/);
  // no known address (local dev): only the wallet and daily limits apply
  assert.equal(plan({ ipHour: 99, ipDay: 99 }, false).ok, true);
});

test("overall daily cap", () => {
  const r = plan({ claimsDay: LIMITS.dailyCap });
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /daily limit/);
});

test("house fallback: sends only while the house keeps its floor", async () => {
  const { houseCanSend, HOUSE_MUSDC } = await import("../src/faucetRules.ts");
  assert.equal(HOUSE_MUSDC.amount, 10_000_000n); // 10 mUSDC by default
  assert.equal(HOUSE_MUSDC.floor, 0n); // nothing held back by default
  assert.equal(houseCanSend(36_744_562n, HOUSE_MUSDC.amount, HOUSE_MUSDC.floor), true); // the 36.7 the house had on 11 Dec
  assert.equal(houseCanSend(9_999_999n, HOUSE_MUSDC.amount, HOUSE_MUSDC.floor), false);
  assert.equal(houseCanSend(1_100_000_000n, 100_000_000n, 1_000_000_000n), true); // lands exactly on the floor
  assert.equal(houseCanSend(1_099_999_999n, 100_000_000n, 1_000_000_000n), false);
  assert.equal(houseCanSend(5_000_000_000n, 0n, 0n), false); // nothing to send
});

test("recovery redeems only whole pairs the house holds, from 1 mUSDC up", async () => {
  const { redeemable } = await import("../src/recover.ts");
  assert.equal(redeemable(5_000_000n, 3_000_000n), 3_000_000n);
  assert.equal(redeemable(0n, 9_000_000n), 0n); // one side only (a reprice): nothing to pair
  assert.equal(redeemable(999_999n, 999_999n), 0n); // under 1 mUSDC: not worth a transaction
});
