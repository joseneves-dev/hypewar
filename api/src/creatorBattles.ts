// Creator battles: anyone can open a battle by backing its pool with their own mUSDC.
//
// 1. quote: the creator picks the channels, metric and length; Hypewar checks them on Twitch and suggests fair opening
//    odds (the same opening price the house's own battles use).
// 2. open: the creator picks the opening odds (5–95%, the suggestion or not) and how much to put in. The API saves a
//    draft and builds ONE transaction: initializeMarket with the house as authority (so the house settles it from
//    Twitch data like every other battle — a creator can't settle their own) + depositLiquidity from the creator's
//    wallet. The house signs its part and hands the transaction back; the creator signs and sends it from the browser.
//    It is all-or-nothing on-chain: no market without the creator's money, and the creator's money only in that market.
// 3. confirm: the page says it landed; the API checks the chain and opens the battle (the worker's reconcileDrafts
//    would also open it within a few minutes, or drop a draft that never landed).
//
// The house pays the new accounts' rent (pm-AMM charges the authority), so requests are limited per wallet, per network
// and overall (creatorRules.ts), counted under a lock and recorded before the house signs anything. The house does not
// reprice creator battles (the creator's odds stand: traders move them) and has no liquidity in them; after settlement
// the creator collects what the pool returns from My picks (claimLpResiduals + claimWinnings, their own wallet).
import { ComputeBudgetProgram, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { CU } from "@pm-amm/sdk";
import { config } from "./config.js";
import { inTx, pool } from "./db.js";
import { connection, resolverClient, withTimeout } from "./solana.js";
import { insertDraft, prepareBattle, snapshotMarket, type Metric } from "./battles.js";
import { checkCreatorLimits, marketIsHouses, validateCreator, type CreatorCounts } from "./creatorRules.js";

const CREATOR_LOCK = 7_310_460;
/** The house pays each creator market's rent (pm-AMM charges the authority, and it is never returned). Creator battles
 *  stop opening while the house has less than the faucet/settlement floor plus this reserve, so however many wallets
 *  someone makes, the house always keeps enough for settlement and its own battles. */
const SOL_FLOOR = (Number(process.env.RESOLVER_SOL_FLOOR ?? 0.75) + Number(process.env.CREATOR_SOL_RESERVE ?? 1)) * LAMPORTS_PER_SOL;
/** A creator needs a little SOL for the fee and their LP position account. */
const CREATOR_MIN_SOL = 0.005 * LAMPORTS_PER_SOL;

type Body = { a?: unknown; b?: unknown; line?: unknown; metric?: unknown; minutes?: unknown; creator?: unknown; priceBps?: unknown; liquidity?: unknown };
type Fail = { ok: false; status: number; error: string };

const battleInput = (o: Body) => ({
  a: String(o.a ?? ""), b: o.b == null || o.b === "" ? null : String(o.b),
  line: o.line == null || o.line === "" ? undefined : (o.line as number), metric: (o.metric ?? "peak_viewers") as Metric,
  minutes: Number(o.minutes ?? 60), liquidity: 100,
});
/** Problems with what the creator typed (wrong channel, line already reached, ...) are theirs to fix: shown as 400.
 *  Twitch or network failures (raw upstream text, missing credentials) are logged and shown as "try again". */
const UPSTREAM = /^(Helix |Twitch token|TWITCH_)|fetch failed|abort|timed out|ECONN|ETIMEDOUT|ENOTFOUND|429|5\d\d/i;
const userError = (e: unknown): Fail => {
  const msg = String((e as Error)?.message ?? e);
  if (UPSTREAM.test(msg) && !/^Twitch is unavailable/.test(msg)) {
    console.warn(`[creator] Twitch check failed: ${msg.slice(0, 300)}`);
    return { ok: false, status: 503, error: "Couldn't reach Twitch to check the channels — try again in a minute" };
  }
  return { ok: false, status: 400, error: msg.slice(0, 300) };
};

/** Hypewar's suggested opening odds for a battle the creator is setting up. */
export async function quoteCreatorBattle(o: Body) {
  const minutes = Number(o.minutes ?? 60);
  if (!Number.isFinite(minutes) || minutes < 30 || minutes > 7 * 24 * 60) return { ok: false as const, status: 400, error: "A battle runs from 30 minutes to 7 days" };
  let b;
  try { b = await prepareBattle(battleInput(o)); } catch (e) { return userError(e); }
  return {
    ok: true as const, title: b.title, kind: b.kind, suggestedBps: b.startPriceBps,
    sideA: b.sideA, sideB: b.sideB, line: b.opts.line ?? null, metric: b.opts.metric, minutes: b.opts.minutes,
  };
}

async function counts(db: Pick<typeof pool, "query">, wallet: string, ip: string | null): Promise<CreatorCounts> {
  const { rows } = await db.query<{ wallet_open: string; all_open: string; ip_hour: string }>(
    `SELECT
       (SELECT count(*) FROM markets WHERE creator = $1 AND (status = 'open' OR (status = 'draft' AND created_at > now() - interval '4 minutes'))) AS wallet_open,
       (SELECT count(*) FROM markets WHERE creator IS NOT NULL AND (status = 'open' OR (status = 'draft' AND created_at > now() - interval '4 minutes'))) AS all_open,
       (SELECT count(*) FROM creator_attempts WHERE ip = $2 AND created_at > now() - interval '1 hour') AS ip_hour`,
    [wallet, ip]);
  return { walletOpen: Number(rows[0].wallet_open), allOpen: Number(rows[0].all_open), ipHour: Number(rows[0].ip_hour) };
}

/** Build the creator's transaction (house-signed) and save the battle as a draft. */
export async function openCreatorBattle(o: Body, ip: string | null) {
  let c;
  try { c = validateCreator(o); } catch (e) { return userError(e); }
  const creatorPk = new PublicKey(c.wallet);
  // Cheap checks first, so a request that can't work costs no Twitch calls and isn't recorded.
  const pre = checkCreatorLimits(await counts(pool, c.wallet, ip), Boolean(ip));
  if (pre) return { ok: false as const, ...pre };
  const { client, kp } = await resolverClient();
  const ata = getAssociatedTokenAddressSync(config.collateralMint, creatorPk);
  const [houseSol, sol, musdc] = await Promise.all([
    withTimeout(connection.getBalance(kp.publicKey), 10_000, "house balance"),
    withTimeout(connection.getBalance(creatorPk), 10_000, "wallet balance"),
    withTimeout(connection.getTokenAccountBalance(ata), 10_000, "mUSDC balance").then((r) => r.value.uiAmount ?? 0, () => 0),
  ]);
  if (houseSol < SOL_FLOOR) return { ok: false as const, status: 503, error: "Hypewar can't open new battles right now — try again later" };
  if (sol < CREATOR_MIN_SOL) return { ok: false as const, status: 400, error: "Your wallet needs a little SOL for the fee — get test funds first" };
  if (musdc < c.liquidity) return { ok: false as const, status: 400, error: `Your wallet has ${musdc.toLocaleString("en-US")} mUSDC — not enough to back the pool with ${c.liquidity.toLocaleString("en-US")}` };

  let b;
  try { b = await prepareBattle(battleInput(o)); } catch (e) { return userError(e); }
  // The same limits under a lock, with the attempt AND the draft written inside it: the per-wallet and overall counts
  // read drafts, so a draft saved after the lock would let parallel requests all pass.
  const res = await inTx(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock($1)", [CREATOR_LOCK]);
    const l = checkCreatorLimits(await counts(db, c.wallet, ip), Boolean(ip));
    if (l) return { limited: l } as const;
    await db.query("INSERT INTO creator_attempts (wallet, ip) VALUES ($1, $2)", [c.wallet, ip]);
    return { draft: await insertDraft(b, (id) => client.marketPda(id).toBase58(),
      { wallet: c.wallet, liquidity: c.liquidity, openingP: c.priceBps / 10_000, suggestedP: b.startPriceBps / 10_000 }, db) } as const;
  });
  if ("limited" in res) return { ok: false as const, ...res.limited };
  const draft = res.draft;
  try {
    const authority = client.walletPubkey();
    const ixs = [
      ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }),
      await client.ix.initializeMarket({ authority, marketId: draft.marketId, endTs: b.endTs, initialPriceBps: c.priceBps, name: b.name }),
      await client.ix.depositLiquidity({ signer: creatorPk, market: new PublicKey(draft.pda), amount: Math.floor(c.liquidity * 1e6) }),
    ];
    const { blockhash, lastValidBlockHeight } = await withTimeout(connection.getLatestBlockhash("confirmed"), 10_000, "blockhash");
    const tx = new Transaction({ feePayer: creatorPk, blockhash, lastValidBlockHeight }).add(...ixs);
    tx.partialSign(kp);
    const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
    return { ok: true as const, id: draft.id, pda: draft.pda, title: b.title, tx: serialized, lastValidBlockHeight };
  } catch (e) {
    await pool.query("DELETE FROM markets WHERE id = $1 AND status = 'draft'", [draft.id]); // nothing was signed or sent
    console.warn(`[creator] building the transaction failed: ${(e as Error).message}`);
    return { ok: false as const, status: 503, error: "Couldn't prepare the battle — try again in a moment" };
  }
}

/** The page sent the transaction: open the battle once the chain has the market. */
export async function confirmCreatorBattle(id: string) {
  if (!/^\d{1,18}$/.test(id)) return { ok: false as const, status: 400, error: "invalid battle id" };
  const { rows } = await pool.query<{ market_pda: string; status: string }>("SELECT market_pda, status FROM markets WHERE id = $1 AND creator IS NOT NULL", [id]);
  const m = rows[0];
  if (!m) return { ok: false as const, status: 404, error: "not found" };
  if (m.status !== "draft") return { ok: true as const, status: m.status };
  const { client } = await resolverClient();
  const onchain = await withTimeout(client.fetchMarket(new PublicKey(m.market_pda)), 15_000, "fetch market").catch(() => null);
  if (!onchain) return { ok: true as const, status: "draft" };
  if (!marketIsHouses(onchain, client.walletPubkey(), config.collateralMint)) {
    await pool.query("DELETE FROM markets WHERE id = $1 AND status = 'draft'", [id]);
    console.warn(`[creator] battle ${id}: the market at ${m.market_pda} wasn't created by Hypewar's transaction — dropped`);
    return { ok: false as const, status: 400, error: "That market wasn't created by Hypewar's transaction, so the battle was dropped" };
  }
  const up = await pool.query("UPDATE markets SET status = 'open' WHERE id = $1 AND status = 'draft'", [id]);
  if (up.rowCount) {
    console.log(`[creator] battle ${id} opened (${m.market_pda})`);
    await snapshotMarket(id, { memo: "start" }).catch((e) => console.warn(`[creator] ${id}: start snapshot failed: ${(e as Error).message}`));
  }
  return { ok: true as const, status: "open" };
}
