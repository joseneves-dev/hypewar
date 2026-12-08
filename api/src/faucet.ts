// Devnet faucet for judges and testers: 1,000 mUSDC (pm-AMM faucet) + a little SOL
// for fees from the resolver wallet.
// Limits (stored in Postgres, so they survive restarts):
//   - mUSDC: 1 claim per wallet per hour
//   - SOL: sent with the claim, and again later ("top-up") when a wallet runs low — every first pick on a new battle
//     opens two token accounts (~0.004 SOL), so a guest wallet runs dry after a few battles. At most
//     SOL_DRIPS_PER_WALLET_DAY drips per wallet per day.
//   - per network (IP): PER_IP_PER_HOUR and PER_IP_PER_DAY attempts, failed ones included — an attempt is recorded
//     BEFORE anything is sent, so a request that keeps failing upstream can't be repeated for free
//   - FAUCET_DAILY_CAP successful claims per day overall
//   - SOL is only sent while the resolver keeps more than RESOLVER_SOL_FLOOR SOL, because the
//     resolver pays for memos and market settlement — the faucet must never starve it.
// The limit check and the attempt's record happen under a short database lock, so concurrent claims can't both pass;
// the sends happen outside it (one slow claim doesn't make everyone else wait).
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { inTx, pool } from "./db.js";
import { connection, faucetMusdc, loadFaucetPayer, withTimeout } from "./solana.js";
import { SOL_DRIP, planClaim, type FaucetCounts } from "./faucetRules.js";

const SOL_FLOOR = Number(process.env.RESOLVER_SOL_FLOOR ?? 0.75) * LAMPORTS_PER_SOL;
const FAUCET_LOCK = 7_310_444;

export type FaucetResult = { ok: true; musdc: boolean; sol: boolean; notes: string[] } | { ok: false; status: number; error: string };

const inFlight = new Set<string>(); // one claim per wallet at a time (two at once could both get SOL)

export async function claimFaucet(wallet: string, ip: string | null): Promise<FaucetResult> {
  let pk: PublicKey;
  try {
    pk = new PublicKey(wallet);
    if (!PublicKey.isOnCurve(pk.toBytes())) throw new Error("off-curve");
  } catch {
    return { ok: false, status: 400, error: "Not a valid wallet address" };
  }
  const key = pk.toBase58();
  if (inFlight.has(key)) return { ok: false, status: 429, error: "Faucet busy — try again in a few seconds" };
  inFlight.add(key);
  try {
    const counts = async (db: Pick<typeof pool, "query">) => {
      const { rows } = await db.query<Record<keyof FaucetCounts, string>>(
        `SELECT
           count(*) FILTER (WHERE wallet = $1 AND musdc AND created_at > now() - interval '1 hour') AS "walletMusdcHour",
           count(*) FILTER (WHERE wallet = $1 AND sol) AS "walletSolDay",
           count(*) FILTER (WHERE ip = $2 AND created_at > now() - interval '1 hour') AS "ipHour",
           count(*) FILTER (WHERE ip = $2) AS "ipDay",
           count(*) FILTER (WHERE musdc OR sol) AS "claimsDay"
         FROM faucet_claims WHERE created_at > now() - interval '1 day'`,
        [key, ip],
      );
      return Object.fromEntries(Object.entries(rows[0]).map(([k, v]) => [k, Number(v)])) as FaucetCounts;
    };
    // The wallet's SOL balance, read once (never rejects: a failed read is just "unknown").
    const balance = withTimeout(connection.getBalance(pk), 8_000, "balance").then((v) => ({ ok: true as const, v }), (e: Error) => ({ ok: false as const, e }));
    // A quick check first: a top-up for a wallet that still has enough SOL is refused before anything is recorded, so
    // pressing "Get test funds" again doesn't use up the network's attempts.
    const pre = planClaim(await counts(pool), Boolean(ip));
    if (!pre.ok) return pre;
    if (!pre.musdc) {
      const b = await balance;
      if (b.ok && b.v >= pre.solBelow) return { ok: false, status: 429, error: "This wallet already claimed in the last hour" };
    }
    // The same check under a short lock (two claims at once can't both pass), and the attempt recorded BEFORE anything
    // is sent: it counts toward the network's limits even if every send fails.
    const plan = await inTx(async (db) => {
      await db.query("SELECT pg_advisory_xact_lock($1)", [FAUCET_LOCK]);
      const p = planClaim(await counts(db), Boolean(ip));
      if (!p.ok) return p;
      const ins = await db.query<{ id: string }>("INSERT INTO faucet_claims (wallet, ip) VALUES ($1, $2) RETURNING id", [key, ip]);
      return { ...p, id: ins.rows[0].id };
    });
    if (!plan.ok) return plan;

    const notes: string[] = [];
    let musdc = false;
    let sol = false;
    // The mUSDC request while the balance read finishes: the whole claim stays well under the website's 55 s wait.
    const [m, b] = await Promise.all([
      plan.musdc ? faucetMusdc(key).then(() => null, (e: Error) => e) : Promise.resolve(null),
      balance,
    ]);
    const bal = b.ok ? { status: "fulfilled" as const, value: b.v } : { status: "rejected" as const, reason: b.e };
    if (plan.musdc) {
      if (!m) musdc = true;
      else {
        console.warn(`[faucet] mUSDC upstream failed: ${m.message}`);
        notes.push("mUSDC faucet unavailable right now");
      }
    }
    try {
      if (bal.status === "rejected") throw bal.reason;
      if (bal.value >= plan.solBelow) {
        notes.push("Wallet already has enough SOL for fees");
      } else {
        const payer = await loadFaucetPayer();
        if ((await withTimeout(connection.getBalance(payer.publicKey), 8_000, "balance")) - SOL_DRIP < SOL_FLOOR) {
          notes.push("SOL faucet is low — get devnet SOL at faucet.solana.com");
        } else {
          const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: pk, lamports: SOL_DRIP }));
          await withTimeout(sendAndConfirmTransaction(connection, tx, [payer], { commitment: "confirmed" }), 20_000, "SOL drip");
          sol = true;
        }
      }
    } catch (e) {
      console.warn(`[faucet] SOL drip failed: ${(e as Error).message}`);
      notes.push("SOL drip failed — get devnet SOL at faucet.solana.com");
    }
    if (musdc || sol) await pool.query("UPDATE faucet_claims SET musdc = $2, sol = $3 WHERE id = $1", [plan.id, musdc, sol]);
    if (musdc || sol) return { ok: true, musdc, sol, notes };
    // A top-up for a wallet that still has enough SOL: nothing to give.
    if (!plan.musdc && bal.status === "fulfilled" && bal.value >= plan.solBelow) return { ok: false, status: 429, error: "This wallet already claimed in the last hour" };
    return { ok: false, status: 502, error: notes.join(". ") || "Faucet failed" };
  } finally {
    inFlight.delete(key);
  }
}
