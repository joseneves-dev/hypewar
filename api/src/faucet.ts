// Devnet faucet for judges and testers: 1,000 mUSDC (pm-AMM faucet) + a little SOL
// for fees from the resolver wallet.
// Limits (stored in Postgres, so they survive restarts):
//   - 1 claim per wallet per hour, 5 per IP per hour, FAUCET_DAILY_CAP claims per day overall
//   - SOL is only sent while the resolver keeps more than RESOLVER_SOL_FLOOR SOL, because the
//     resolver pays for memos and market settlement — the faucet must never starve it.
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { pool } from "./db.js";
import { connection, faucetMusdc, loadFaucetPayer, withTimeout } from "./solana.js";

const SOL_DRIP = 0.02 * LAMPORTS_PER_SOL; // fees + a few token accounts (rent ~0.002 each); stretches the SOL budget for guest wallets
const SOL_FLOOR = Number(process.env.RESOLVER_SOL_FLOOR ?? 0.75) * LAMPORTS_PER_SOL;
const DAILY_CAP = Number(process.env.FAUCET_DAILY_CAP ?? 200);
const PER_IP_PER_HOUR = 5; // friends on one Wi-Fi / a demo room share an IP

export type FaucetResult = { ok: true; musdc: boolean; sol: boolean; notes: string[] } | { ok: false; status: number; error: string };

let busy = false; // one claim at a time keeps the limit checks race-free in this process

export async function claimFaucet(wallet: string, ip: string | null): Promise<FaucetResult> {
  let pk: PublicKey;
  try {
    pk = new PublicKey(wallet);
    if (!PublicKey.isOnCurve(pk.toBytes())) throw new Error("off-curve");
  } catch {
    return { ok: false, status: 400, error: "Not a valid wallet address" };
  }
  if (busy) return { ok: false, status: 429, error: "Faucet busy — try again in a few seconds" };
  busy = true;
  try {
    const key = pk.toBase58();
    const { rows } = await pool.query<{ w: string; i: string; d: string }>(
      `SELECT
         count(*) FILTER (WHERE wallet = $1 AND musdc AND created_at > now() - interval '1 hour') AS w,
         count(*) FILTER (WHERE ip = $2 AND created_at > now() - interval '1 hour') AS i,
         count(*) FILTER (WHERE created_at > now() - interval '1 day') AS d
       FROM faucet_claims WHERE created_at > now() - interval '1 day'`,
      [key, ip],
    );
    const c = rows[0];
    if (Number(c.w) > 0) return { ok: false, status: 429, error: "This wallet already claimed in the last hour" };
    if (ip && Number(c.i) >= PER_IP_PER_HOUR) return { ok: false, status: 429, error: "Too many claims from your network — try again later" };
    if (Number(c.d) >= DAILY_CAP) return { ok: false, status: 429, error: "Faucet daily limit reached — try again tomorrow" };

    const notes: string[] = [];
    let musdc = false;
    let sol = false;
    try {
      await faucetMusdc(key);
      musdc = true;
    } catch (e) {
      console.warn(`[faucet] mUSDC upstream failed: ${(e as Error).message}`);
      notes.push("mUSDC faucet unavailable right now");
    }
    try {
      if ((await withTimeout(connection.getBalance(pk), 15_000, "balance")) >= SOL_DRIP) {
        notes.push("Wallet already has enough SOL for fees");
      } else {
        const payer = await loadFaucetPayer();
        if ((await withTimeout(connection.getBalance(payer.publicKey), 15_000, "balance")) - SOL_DRIP < SOL_FLOOR) {
          notes.push("SOL faucet is low — get devnet SOL at faucet.solana.com");
        } else {
          const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: pk, lamports: SOL_DRIP }));
          await withTimeout(sendAndConfirmTransaction(connection, tx, [payer], { commitment: "confirmed" }), 30_000, "SOL drip");
          sol = true;
        }
      }
    } catch (e) {
      console.warn(`[faucet] SOL drip failed: ${(e as Error).message}`);
      notes.push("SOL drip failed — get devnet SOL at faucet.solana.com");
    }
    if (!musdc && !sol) return { ok: false, status: 502, error: notes.join(". ") || "Faucet failed" };
    await pool.query("INSERT INTO faucet_claims (wallet, ip, musdc, sol) VALUES ($1, $2, $3, $4)", [key, ip, musdc, sol]);
    return { ok: true, musdc, sol, notes };
  } finally {
    busy = false;
  }
}
