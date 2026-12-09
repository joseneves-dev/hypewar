// House repricing maths (pure, tested): how much the house must swap into its own pm-AMM pool to move the price to
// Hypewar's estimate. Nobody picks most battles, so without this their price stays at the opening odds while the
// live numbers move, and anyone could buy the leader cheap from the house's liquidity (tw-29: tarik leading at 50/50).
//
// pm-AMM keeps the pool on the curve  x = L·(uΦ(u) + φ(u) − u),  y = L·(uΦ(u) + φ(u)),  P(YES) = Φ(u),
// with x = YES reserve, y = NO reserve, L = L_eff = L₀·√(end − t). Accrual shrinks x, y and L together, so u (the
// price) doesn't move with time; only swaps move it. Buying YES with n mUSDC (after the fee) mints n YES + n NO,
// adds the n NO to the pool (y += n) and pays out YES, so reaching u* costs  n = L·(g(u*) − g(u₀)),  g(u) = uΦ+φ.
// Buying NO: x += n, so  n = L·(h(u*) − h(u₀)),  h(u) = g(u) − u.
import { capitalPhi, estimateSwapOutput, phi, phiInv } from "@pm-amm/sdk/math";

/** pm-AMM swap fee (2%), taken from the amount paid in. Half of it comes back to the house as the market creator. */
export const SWAP_FEE = 0.02;

export interface PoolState { reserveYes: number; reserveNo: number; lZero: number; endSec: number; lastAccrualSec: number }
export interface RepriceTrade { direction: "usdcToYes" | "usdcToNo"; amount: number; minOutput: number; priceBefore: number; priceAfter: number; capped: boolean }

const g = (u: number) => u * capitalPhi(u) + phi(u);
const h = (u: number) => g(u) - u;
const clampU = (u: number) => Math.max(-6, Math.min(6, u));

/** Current u (price = Φ(u)) and L_eff now. Null when the pool has no liquidity or has ended. */
export function poolNow(s: PoolState, nowSec: number): { u: number; lNow: number; scale: number } | null {
  if (!(s.lZero > 0) || nowSec >= s.endSec) return null;
  const lLast = s.lZero * Math.sqrt(Math.max(1, s.endSec - s.lastAccrualSec));
  const lNow = s.lZero * Math.sqrt(Math.max(1, s.endSec - nowSec));
  const u = (s.reserveNo - s.reserveYes) / lLast;
  return Number.isFinite(u) ? { u: clampU(u), lNow, scale: lNow / lLast } : null;
}

/**
 * The swap (amounts in micro-mUSDC, paid in, fee included) that moves the pool's YES price to `target`, or null when
 * it's already within `minGap` of it. `budget` caps the amount; a capped trade moves the price only part of the way.
 * minOutput leaves 3% for slippage (other trades landing first) and for estimate error.
 */
export function repriceTrade(s: PoolState, nowSec: number, target: number, opts: { minGap: number; budget: number }): RepriceTrade | null {
  const now = poolNow(s, nowSec);
  if (!now || !(target > 0 && target < 1) || !(opts.budget > 0)) return null;
  const priceBefore = capitalPhi(now.u);
  if (Math.abs(target - priceBefore) < opts.minGap) return null;
  const uT = clampU(phiInv(target));
  const yes = uT > now.u;
  const f = yes ? g : h;
  let net = now.lNow * (f(uT) - f(now.u));
  if (!(net > 0)) return null;
  const maxNet = opts.budget * (1 - SWAP_FEE);
  const capped = net > maxNet;
  if (capped) net = maxNet;
  // Price after (inverting f on the curve, for a capped trade).
  const want = f(now.u) + net / now.lNow;
  let lo = yes ? now.u : -6, hi = yes ? 6 : now.u;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if ((f(mid) < want) === yes) lo = mid; else hi = mid;
  }
  const priceAfter = capitalPhi((lo + hi) / 2);
  const est = estimateSwapOutput(s.reserveYes * now.scale, s.reserveNo * now.scale, now.lNow, net, yes ? "yes" : "no").output;
  const amount = Math.floor(net / (1 - SWAP_FEE));
  if (amount < 10_000) return null; // under 0.01 mUSDC: not worth a transaction
  return { direction: yes ? "usdcToYes" : "usdcToNo", amount, minOutput: Math.floor(est * 0.97), priceBefore, priceAfter, capped };
}
