// House repricing (see repriceCore.ts for the maths): the house swaps into its own pool so a battle's price follows
// Hypewar's live estimate instead of sitting at the opening odds until somebody picks.
import { PublicKey } from "@solana/web3.js";
import { i80f48ToNumber } from "@pm-amm/sdk";
import { resolverClient, withTimeout } from "./solana.js";
import { lpShares } from "./lp.js";
import { repriceTrade, type RepriceTrade } from "./repriceCore.js";

/** Reprice only when the market is at least this far from the estimate (4 points: a battle at 55% shouldn't sit at 50/50). */
export const REPRICE_GAP = Number(process.env.REPRICE_GAP ?? 0.04);
/** Most the house spends repricing one market, in mUSDC (it gets YES/NO tokens back, worth about what it paid). */
export const REPRICE_MAX_MUSDC = Number(process.env.REPRICE_MAX_MUSDC ?? 100);

/**
 * Move one market's price to `target` (P(YES)), spending at most `budgetMusdc`. Reads the pool fresh from chain.
 * Returns the trade sent (with its signature), or null when there's nothing to do (close enough, no liquidity of
 * ours left in the pool, trading over).
 */
export async function repriceMarket(marketPda: string, target: number, budgetMusdc: number): Promise<(RepriceTrade & { sig: string }) | "empty" | null> {
  const pda = new PublicKey(marketPda);
  const { client } = await resolverClient();
  const a = await withTimeout(client.fetchMarket(pda), 20_000, "market");
  if (!a || a.resolved) return null;
  // No liquidity left at all (ours was pulled): nobody can pick, and the "price" shown is just the opening odds.
  if (!(i80f48ToNumber(a.lZero) > 0)) return "empty";
  // Only while our liquidity is in the pool: after a pull there's nothing of ours to protect, and the price is
  // whatever the remaining traders make it.
  if ((await lpShares(pda)).shares === 0n) return null;
  const trade = repriceTrade({
    reserveYes: i80f48ToNumber(a.reserveYes), reserveNo: i80f48ToNumber(a.reserveNo), lZero: i80f48ToNumber(a.lZero),
    endSec: Number(a.endTs.toString()), lastAccrualSec: Number(a.lastAccrualTs.toString()),
  }, Math.floor(Date.now() / 1000) + 30, target, { minGap: REPRICE_GAP, budget: Math.floor(budgetMusdc * 1e6) });
  if (!trade) return null;
  const sig = await withTimeout(client.send.swap(pda, trade.direction, trade.amount, trade.minOutput), 60_000, "reprice swap");
  return { ...trade, sig };
}
