// Gets the house's mUSDC back early from battles whose liquidity was already pulled (result known before the end:
// line crossed, streamer went live). A pull leaves the house holding YES and NO tokens of that market until it settles;
// every YES+NO pair is worth exactly 1 mUSDC, so redeemPair turns the pairs into mUSDC now instead of at settlement.
// What's left (the winning side's extra tokens) is still cashed in by claimWinnings when the battle settles.
// Nothing here touches a battle's pool: picks, odds and payouts are unchanged.
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { pool } from "./db.js";
import { connection, resolverClient, withTimeout } from "./solana.js";

/** Smallest redeem worth a transaction: 1 mUSDC (base units). */
const MIN_PAIRS = 1_000_000n;

/** Pairs the house can redeem: the smaller of its YES and NO balances. */
export const redeemable = (yes: bigint, no: bigint): bigint => {
  const pairs = yes < no ? yes : no;
  return pairs >= MIN_PAIRS ? pairs : 0n;
};

const balanceOf = (ata: PublicKey) =>
  withTimeout(connection.getTokenAccountBalance(ata), 10_000, "token balance").then((r) => BigInt(r.value.amount), () => 0n);

/** One pass over the unsettled battles. Returns the mUSDC recovered. */
export async function redeemHousePairs(): Promise<number> {
  const { client, kp } = await resolverClient();
  const { rows } = await pool.query<{ id: string; market_pda: string }>(
    "SELECT id, market_pda FROM markets WHERE status IN ('open','proposed','review') AND market_pda IS NOT NULL ORDER BY id");
  let total = 0n;
  for (const r of rows) {
    try {
      const market = new PublicKey(r.market_pda);
      const [yes, no] = await Promise.all([
        balanceOf(getAssociatedTokenAddressSync(client.yesMint(market), kp.publicKey)),
        balanceOf(getAssociatedTokenAddressSync(client.noMint(market), kp.publicKey)),
      ]);
      const pairs = redeemable(yes, no);
      if (!pairs) continue;
      const sig = await withTimeout(client.send.redeemPair(market, pairs), 60_000, "redeem pair");
      total += pairs;
      console.log(`[recover] ${r.id}: ${Number(pairs) / 1e6} mUSDC back to the house (${sig})`);
    } catch (e) {
      console.warn(`[recover] ${r.id}: ${(e as Error).message}`);
    }
    await new Promise((res) => setTimeout(res, 300)); // leave RPC headroom for the worker
  }
  return Number(total) / 1e6;
}

let timer: NodeJS.Timeout | null = null;
/** First pass a minute after start, then hourly (pulls happen as lines are crossed). */
export function startRecovery(everyMs = 60 * 60_000) {
  const run = () => redeemHousePairs()
    .then((n) => { if (n > 0) console.log(`[recover] pass done: ${n} mUSDC back to the house`); })
    .catch((e) => console.warn(`[recover] pass failed: ${(e as Error).message}`));
  setTimeout(run, 60_000).unref();
  timer = setInterval(run, everyMs);
  timer.unref();
}
