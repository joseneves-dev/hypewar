// Devnet faucet for judges and testers: 1,000 mUSDC (pm-AMM faucet) + a little
// SOL for fees from the resolver wallet. One claim per wallet per hour.
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { connection, faucetMusdc, loadResolver } from "./solana.js";

const SOL_DRIP = 0.05 * LAMPORTS_PER_SOL;
const WINDOW_MS = 60 * 60 * 1000;
const lastClaim = new Map<string, number>();

export type FaucetResult = { ok: true; musdc: boolean; sol: boolean; notes: string[] } | { ok: false; status: number; error: string };

export async function claimFaucet(wallet: string): Promise<FaucetResult> {
  let pk: PublicKey;
  try {
    pk = new PublicKey(wallet);
    if (!PublicKey.isOnCurve(pk.toBytes())) throw new Error("off-curve");
  } catch {
    return { ok: false, status: 400, error: "Not a valid wallet address" };
  }
  const key = pk.toBase58();
  const prev = lastClaim.get(key);
  if (prev && Date.now() - prev < WINDOW_MS) {
    const mins = Math.ceil((WINDOW_MS - (Date.now() - prev)) / 60_000);
    return { ok: false, status: 429, error: `Already claimed — try again in ${mins} min` };
  }
  lastClaim.set(key, Date.now());

  const notes: string[] = [];
  let musdc = false;
  let sol = false;
  try {
    await faucetMusdc(key);
    musdc = true;
  } catch (e) {
    notes.push(`mUSDC: ${(e as Error).message}`);
  }
  try {
    if ((await connection.getBalance(pk)) < SOL_DRIP) {
      const resolver = await loadResolver();
      const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: resolver.publicKey, toPubkey: pk, lamports: SOL_DRIP }));
      await sendAndConfirmTransaction(connection, tx, [resolver], { commitment: "confirmed" });
      sol = true;
    } else {
      notes.push("SOL: wallet already has enough for fees");
    }
  } catch (e) {
    notes.push(`SOL: ${(e as Error).message}`);
  }
  if (!musdc && !sol && notes.every((n) => !n.includes("already has enough"))) {
    lastClaim.delete(key); // nothing was sent; let them retry
    return { ok: false, status: 502, error: notes.join("; ") || "Faucet failed" };
  }
  return { ok: true, musdc, sol, notes };
}
