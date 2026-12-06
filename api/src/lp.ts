// Pull the house's liquidity out of a market whose result is already known but whose on-chain trading is still open
// (an over/under line crossed early, a streamer who went live). pm-AMM only resolves after the market's on-chain end,
// so without this anyone calling the program directly could buy the known winner at the pool's stale price.
// Withdrawing burns our LP shares for YES+NO tokens (the collateral stays in the vault, so every bettor's winnings
// are still covered); the winning tokens are cashed in by claimWinnings after settlement, as before.
import { PublicKey } from "@solana/web3.js";
import { deriveLpPosition } from "@pm-amm/sdk";
import { config } from "./config.js";
import { resolverClient, withTimeout } from "./solana.js";

/** Our LP position on a market (null if we never had one); capped so a hung RPC can't stall the worker. */
async function lpPosition(market: PublicKey) {
  const { client, kp } = await resolverClient();
  const pos = await withTimeout(client.accounts.lpPosition.fetchNullable(deriveLpPosition(config.pmAmmProgramId, market, kp.publicKey)), 20_000, "lp position");
  return { client, pos };
}

/** Our LP shares on a market (0 if we have none left). */
export async function lpShares(market: PublicKey): Promise<{ shares: bigint }> {
  const { pos } = await lpPosition(market);
  return { shares: pos ? BigInt(pos.shares.toString()) : 0n };
}

/** Withdraw all our liquidity. Returns the transaction signature, or null if there was nothing to withdraw. */
export async function withdrawAllLp(market: PublicKey): Promise<string | null> {
  const { client, pos } = await lpPosition(market);
  if (!pos || BigInt(pos.shares.toString()) === 0n) return null;
  return withTimeout(client.send.withdrawLiquidity(market, pos.shares), 60_000, "withdraw liquidity");
}
