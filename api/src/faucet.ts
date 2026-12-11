// Devnet faucet for judges and testers: 1,000 mUSDC (pm-AMM faucet) + a little SOL
// for fees from the resolver wallet. When the pm-AMM faucet is down (a third-party service; it was paused on 11 Dec
// 2026), the house sends a smaller amount of its own mUSDC instead (HOUSE_MUSDC in faucetRules.ts).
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
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { inTx, pool } from "./db.js";
import { connection, faucetMusdc, loadFaucetPayer, sendHouseMusdc, sendTracked, withTimeout } from "./solana.js";
import { HOUSE_MUSDC, SOL_DRIP, planClaim, toMusdc, type FaucetCounts } from "./faucetRules.js";

const SOL_FLOOR = Number(process.env.RESOLVER_SOL_FLOOR ?? 0.75) * LAMPORTS_PER_SOL;
const FAUCET_LOCK = 7_310_444;

/** `amount`: the mUSDC sent (1,000 from the pm-AMM faucet, less from the house), 0 when none. */
export type FaucetResult = { ok: true; musdc: boolean; amount: number; sol: boolean; notes: string[] } | { ok: false; status: number; error: string };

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
    let amount = 0;
    let sol = false;
    // The mUSDC request while the balance read finishes: the whole claim stays well under the website's 55 s wait.
    // pm-AMM's faucet first; if it fails, the house's own mUSDC (a smaller amount, never under the house's floor).
    const viaHouse = async (why: Error): Promise<number> => {
      console.warn(`[faucet] mUSDC upstream failed, sending the house's: ${why.message}`);
      const r = await sendHouseMusdc(pk, HOUSE_MUSDC.amount, HOUSE_MUSDC.floor);
      // "pending" counts as paid: it was broadcast and may still land, so the wallet must not be able to claim again.
      if (r === "pending") notes.push("Your mUSDC is on its way — it can take a minute to show");
      return r ? toMusdc(HOUSE_MUSDC.amount) : 0;
    };
    const sendMusdc = (): Promise<number | Error> =>
      faucetMusdc(key).then(() => 1000, viaHouse).catch((e: Error) => e);
    const [m, b] = await Promise.all([plan.musdc ? sendMusdc() : Promise.resolve(0), balance]);
    const bal = b.ok ? { status: "fulfilled" as const, value: b.v } : { status: "rejected" as const, reason: b.e };
    if (plan.musdc) {
      if (typeof m === "number" && m > 0) {
        musdc = true;
        amount = m;
      } else {
        if (m instanceof Error) console.warn(`[faucet] house mUSDC failed: ${m.message}`);
        else console.warn("[faucet] house mUSDC is at its floor");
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
          // A slow confirmation is "pending", not a failure: the drip may still land, so it's recorded as sent.
          if ((await sendTracked(tx, [payer], "SOL drip")) === "pending") notes.push("Your SOL is on its way — it can take a minute to show");
          sol = true;
        }
      }
    } catch (e) {
      console.warn(`[faucet] SOL drip failed: ${(e as Error).message}`);
      notes.push("SOL drip failed — get devnet SOL at faucet.solana.com");
    }
    if (musdc || sol) await pool.query("UPDATE faucet_claims SET musdc = $2, sol = $3 WHERE id = $1", [plan.id, musdc, sol]);
    if (musdc || sol) return { ok: true, musdc, amount, sol, notes };
    // A top-up for a wallet that still has enough SOL: nothing to give.
    if (!plan.musdc && bal.status === "fulfilled" && bal.value >= plan.solBelow) return { ok: false, status: 429, error: "This wallet already claimed in the last hour" };
    return { ok: false, status: 502, error: notes.join(". ") || "Faucet failed" };
  } finally {
    inFlight.delete(key);
  }
}
