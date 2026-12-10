// Resolver wallet balances: SOL pays every transaction (memos, market creation, resolves), mUSDC is the house's
// liquidity. Read by /health (SOL, cached) and the daily slate (both, before creating anything).
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { config } from "./config.js";
import { connection, resolverClient, withTimeout } from "./solana.js";

export async function resolverSol(): Promise<number> {
  const { kp } = await resolverClient();
  return (await withTimeout(connection.getBalance(kp.publicKey), 10_000, "SOL balance")) / 1e9;
}

export async function resolverFunds(): Promise<{ sol: number; usdc: number }> {
  const { kp } = await resolverClient();
  const ata = getAssociatedTokenAddressSync(config.collateralMint, kp.publicKey);
  const [sol, usdc] = await Promise.all([
    resolverSol(),
    withTimeout(connection.getTokenAccountBalance(ata), 10_000, "mUSDC balance").then((r) => Number(r.value.uiAmount ?? 0)),
  ]);
  return { sol, usdc };
}

/** The resolver's SOL for /health: one RPC read per `maxAgeMs` at most (a healthcheck every few seconds must not
 *  spend the RPC quota), concurrent callers share it, and the healthcheck never waits on a slow RPC: a stale value is
 *  served while it refreshes, and the very first read waits at most 3 s. A failure is reported as a generic error —
 *  RPC messages can carry the RPC URL and its API key, so the detail goes to the logs only. */
let solCache: { at: number; sol: number | null; error?: string } | null = null;
let solLoading: Promise<void> | null = null;
export async function resolverSolCached(maxAgeMs = 60_000): Promise<{ sol: number | null; error?: string; checkedAt: string | null }> {
  if (!solCache || Date.now() - solCache.at >= maxAgeMs) {
    solLoading ??= resolverSol()
      .then((sol) => { solCache = { at: Date.now(), sol }; })
      .catch((e) => {
        console.warn(`[health] resolver SOL balance failed: ${(e as Error).message}`);
        solCache = { at: Date.now(), sol: null, error: "could not read the resolver balance (RPC error)" };
      })
      .finally(() => { solLoading = null; });
    if (!solCache) await Promise.race([solLoading, new Promise((r) => setTimeout(r, 3_000).unref())]);
  }
  const c = solCache;
  if (!c) return { sol: null, error: "resolver balance not read yet", checkedAt: null };
  return { sol: c.sol, ...(c.error ? { error: c.error } : {}), checkedAt: new Date(c.at).toISOString() };
}
