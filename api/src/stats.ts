// Public traction numbers, read from Solana (not from our DB), so anyone can check them on Explorer.
// For every real battle's pm-AMM market: every transaction that touched it, classified by the signer's
// mUSDC balance change — spent = a bet (volume), received before the end = a sale, after = a claim.
// The resolver wallet (market creator / LP / resolver) is excluded from users and volume.
//
// RPC cost (the public devnet RPC rate-limits bursts): each pass reads every market + vault account in
// batches (3 calls for ~130 markets) and lists signatures only for markets whose accounts changed, plus a
// slow safety sweep (statsCore.dueMarkets). Signatures and read transactions are kept in Postgres, so a
// restart doesn't re-read history. Read failures pause the pass; the next pass resumes where it stopped.
import { createHash } from "node:crypto";
import { PublicKey, type ParsedTransactionWithMeta, type TokenBalance } from "@solana/web3.js";
import { deriveMarketVault } from "@pm-amm/sdk";
import { config } from "./config.js";
import { pool } from "./db.js";
import { connection, resolverClient, withTimeout } from "./solana.js";
import { tradingEndOf } from "./outcome.js";
import { aggregate, dueMarkets, type MarketState } from "./statsCore.js";

const FEE = 0.02; // pm-AMM swap fee (half protocol, half market creator)
const REFRESH_MS = 5 * 60_000;
/** A pass that hit the rate limit (or left transactions unread) is retried sooner so the numbers fill in. */
const PARTIAL_REFRESH_MS = 60_000;
const READS_PER_PASS = 300;
let partial = false;

export interface MarketStats {
  id: string; kind: string; title: string; market: string; status: string; outcome: string | null; resolveSig: string | null;
  trades: number; wallets: number; volume: number; claims: number; paidOut: number;
  /** Liquidity provider (the resolver wallet): mUSDC put in, taken back (residuals + winnings, creator fees), net. */
  lp: { deposited: number; returned: number; net: number; recovered: boolean; pulled: boolean };
}
export interface Stats {
  updatedAt: string; network: "devnet"; programId: string; mint: string;
  totals: { battles: number; settled: number; live: number; trades: number; wallets: number; volume: number; feesEst: number; claims: number; paidOut: number; faucetWallets: number; lpDeposited: number; lpReturned: number; lpNetSettled: number; lpSettledBattles: number };
  markets: MarketStats[];
}

let cached: Stats | null = null;
let computing: Promise<Stats> | null = null;

const mint = config.collateralMint.toBase58();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Failed reads after which a signature is left out (it can't be read: dropped fork, or always times out). */
const MAX_ATTEMPTS = 6;
const is429 = (e: unknown) => /429|too many/i.test(String((e as Error)?.message));

/** mUSDC change for `owner` in one transaction (UI units). */
function usdcDelta(tx: ParsedTransactionWithMeta, owner: string): number {
  const sum = (bals: TokenBalance[] | null | undefined) =>
    (bals ?? []).filter((b) => b.mint === mint && b.owner === owner).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount ?? 0), 0);
  return sum(tx.meta?.postTokenBalances) - sum(tx.meta?.preTokenBalances);
}

/** One transaction, paced, with backoff on 429. null = not available yet (stays unread, retried next pass). */
async function readTx(sig: string, resolver: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await sleep(attempt ? 1500 * 2 ** attempt : 250); // leave RPC headroom for the worker and market creation
    try {
      const tx = await withTimeout(connection.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0 }), 20_000, "transaction");
      if (!tx || tx.blockTime == null) return null; // no blockTime yet: a claim would be counted as a sale forever
      const signer = tx.transaction.message.accountKeys.find((k) => k.signer)?.pubkey.toBase58() ?? null;
      return { signer, d: signer ? usdcDelta(tx, signer) : 0, dRes: usdcDelta(tx, resolver), blockTime: tx.blockTime };
    } catch (e) {
      if (!is429(e)) throw e;
    }
  }
  throw new Error("RPC rate limit (429) — stats will retry on the next refresh");
}

/** Hash of each market account + its mUSDC vault, read at "finalized" (never newer than the "confirmed"
 *  signature listing that follows, so a change seen here is always listed). null = couldn't read. */
async function accountHashes(pdas: string[]): Promise<Map<string, string> | null> {
  const keys = pdas.flatMap((p) => { const pk = new PublicKey(p); return [pk, deriveMarketVault(config.pmAmmProgramId, pk)]; });
  const infos: Awaited<ReturnType<typeof connection.getMultipleAccountsInfo>> = [];
  try {
    for (let i = 0; i < keys.length; i += 100) infos.push(...(await withTimeout(connection.getMultipleAccountsInfo(keys.slice(i, i + 100), "finalized"), 20_000, "accounts")));
  } catch (e) {
    console.warn(`[stats] account read failed: ${(e as Error).message} — no change detection this pass`);
    return null;
  }
  const out = new Map<string, string>();
  pdas.forEach((p, i) => {
    const h = createHash("sha256");
    for (const info of [infos[2 * i], infos[2 * i + 1]]) h.update(info ? info.data : Buffer.from("none")).update("|");
    out.set(p, h.digest("hex"));
  });
  return out;
}

/** Signatures on a market newer than `until` (all of them the first time), paged 1000 at a time.
 *  Returns the successful ones and the newest listed (the next cursor). */
async function listSigs(pda: string, until: string | undefined) {
  const ok: string[] = [];
  let newest: string | undefined;
  let before: string | undefined;
  for (;;) {
    const page = await withTimeout(connection.getSignaturesForAddress(new PublicKey(pda), { limit: 1000, before, until }), 30_000, "signatures");
    newest ??= page[0]?.signature;
    ok.push(...page.filter((s) => !s.err).map((s) => s.signature));
    if (page.length < 1000) break;
    before = page[page.length - 1].signature;
  }
  return { ok, newest: newest ?? until ?? null };
}

async function compute(): Promise<Stats> {
  const resolver = (await resolverClient()).kp.publicKey.toBase58();
  const { rows } = await pool.query<{ id: string; kind: string; title: string; market_pda: string; status: string; start_ts: Date; end_ts: Date; outcome: string | null; resolve_sig: string | null; lp_recovered_at: Date | null; lp_pulled_at: Date | null; group_pda: string | null; creator: string | null }>(
    `SELECT m.id, m.kind, m.title, m.market_pda, m.status, m.start_ts, m.end_ts, r.outcome, r.resolve_sig, r.lp_recovered_at, r.lp_pulled_at, m.rule->>'group_pda' AS group_pda, m.creator
     FROM markets m LEFT JOIN resolutions r ON r.market_id = m.id WHERE m.market_pda IS NOT NULL AND m.status <> 'draft' AND m.hidden_at IS NULL ORDER BY m.id`);
  const pdas = rows.map((m) => m.market_pda);
  const { rows: st } = await pool.query<{ market_pda: string; newest_sig: string | null; state_hash: string | null; swept_at: Date | null }>(
    "SELECT market_pda, newest_sig, state_hash, swept_at FROM stats_market WHERE market_pda = ANY($1)", [pdas]);
  const state = new Map<string, MarketState>(st.map((s) => [s.market_pda, { newestSig: s.newest_sig, stateHash: s.state_hash, sweptAt: s.swept_at?.getTime() ?? null }]));

  // 1. Which markets changed (account read failed → treat as unchanged; new markets are listed anyway).
  const hashes = await accountHashes(pdas);
  let throttled = hashes === null;
  const { changed, sweep } = dueMarkets(pdas.map((p) => ({ pda: p, hash: hashes ? hashes.get(p)! : state.get(p)?.stateHash ?? null })), state, Date.now());

  // 2. List new signatures for those, store them unread, move the cursor (and the hash only after success).
  for (const pda of [...changed, ...sweep]) {
    try {
      const prev = state.get(pda);
      const { ok, newest } = await listSigs(pda, prev?.newestSig ?? undefined);
      if (ok.length) await pool.query("INSERT INTO stats_tx (sig, market_pda) SELECT unnest($1::text[]), $2 ON CONFLICT DO NOTHING", [ok, pda]);
      await pool.query(
        `INSERT INTO stats_market (market_pda, newest_sig, state_hash, swept_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (market_pda) DO UPDATE SET newest_sig = EXCLUDED.newest_sig, state_hash = COALESCE(EXCLUDED.state_hash, stats_market.state_hash), swept_at = now()`,
        [pda, newest, hashes?.get(pda) ?? null]);
    } catch (e) {
      throttled = true;
      console.warn(`[stats] listing ${pda}: ${(e as Error).message}`);
      if (is429(e)) break; // rate-limited: stop this pass, resume next time
    }
    await sleep(150);
  }

  // 3. Read unread transactions (each once, even if it touched several markets). Fewest failed reads first,
  //    so one signature that never reads can't hold up the others; after MAX_ATTEMPTS it's left out.
  const { rows: unread } = await pool.query<{ sig: string }>(
    "SELECT sig FROM stats_tx WHERE read_at IS NULL AND attempts < $2 GROUP BY sig ORDER BY max(attempts), sig LIMIT $1", [READS_PER_PASS, MAX_ATTEMPTS]);
  let left = unread.length >= READS_PER_PASS;
  let failures = 0;
  const failed = (sig: string) => pool.query("UPDATE stats_tx SET attempts = attempts + 1 WHERE sig = $1", [sig]);
  for (const { sig } of unread) {
    try {
      const t = await readTx(sig, resolver);
      if (!t) { left = true; await failed(sig); continue; }
      await pool.query("UPDATE stats_tx SET signer = $2, d = $3, d_res = $4, block_time = $5, read_at = now() WHERE sig = $1", [sig, t.signer, t.d, t.dRes, t.blockTime]);
      failures = 0;
    } catch (e) {
      left = true;
      console.warn(`[stats] reading ${sig}: ${(e as Error).message}`);
      if (is429(e)) { throttled = true; break; } // rate-limited: stop this pass, resume next time
      await failed(sig).catch(() => {});
      if (++failures >= 3) { throttled = true; break; } // RPC looks unwell (timeouts): don't spend 20 s on each of 300
    }
  }
  partial = throttled || left;

  // 4. Totals from every read transaction.
  const { rows: txs } = await pool.query<{ market_pda: string; signer: string | null; d: number; d_res: number; block_time: string }>(
    "SELECT market_pda, signer, d, d_res, block_time FROM stats_tx WHERE read_at IS NOT NULL AND market_pda = ANY($1)", [pdas]);
  const endOf = new Map(rows.map((m) => [m.market_pda, tradingEndOf(m)]));
  const creatorOf = new Map(rows.map((m) => [m.market_pda, m.creator]));
  const per = aggregate(txs.map((t) => ({ market: t.market_pda, signer: t.signer, d: Number(t.d), dRes: Number(t.d_res), blockTime: Number(t.block_time) })), (p) => endOf.get(p) ?? 0, resolver, (p) => creatorOf.get(p));
  const allWallets = new Set<string>();
  const markets: MarketStats[] = rows.map((m) => {
    const a = per.get(m.market_pda);
    a?.wallets.forEach((w) => allWallets.add(w));
    return {
      id: m.id, kind: m.kind, title: m.title, market: m.market_pda, status: m.status, outcome: m.outcome, resolveSig: m.resolve_sig,
      trades: a?.trades ?? 0, wallets: a?.wallets.size ?? 0, volume: round(a?.volume ?? 0), claims: a?.claims ?? 0, paidOut: round(a?.paidOut ?? 0),
      lp: { deposited: round(a?.lpIn ?? 0), returned: round(a?.lpOut ?? 0), net: round((a?.lpOut ?? 0) - (a?.lpIn ?? 0)), recovered: Boolean(m.lp_recovered_at), pulled: Boolean(m.lp_pulled_at) },
    };
  });
  console.log(`[stats] pass: ${changed.length} changed + ${sweep.length} swept of ${rows.length}, ${unread.length} tx read${partial ? " (partial)" : ""}`);
  const faucet = await pool.query<{ n: string }>("SELECT count(DISTINCT wallet) AS n FROM faucet_claims WHERE musdc OR sol");
  const sum = (k: "trades" | "volume" | "claims" | "paidOut") => markets.reduce((s, x) => s + x[k], 0);
  const volume = round(sum("volume"));
  // A "who peaks highest" group is one battle, however many legs (markets) it has (its legs share one status).
  const units = new Map<string, string>();
  for (const m of rows) if (!units.has(m.group_pda ?? m.id)) units.set(m.group_pda ?? m.id, m.status);
  const count = (st: string) => [...units.values()].filter((x) => x === st).length;
  // The house's result only means something once a battle is settled and its liquidity recovered: money still in live
  // pools next to returns from settled ones read like a loss.
  const done = markets.filter((k) => k.lp.recovered);
  return {
    updatedAt: new Date().toISOString(), network: "devnet", programId: config.pmAmmProgramId.toBase58(), mint,
    totals: {
      battles: units.size, settled: count("resolved"), live: count("open"),
      trades: sum("trades"), wallets: allWallets.size, volume, feesEst: round(volume * FEE), claims: sum("claims"), paidOut: round(sum("paidOut")),
      faucetWallets: Number(faucet.rows[0]?.n ?? 0),
      lpDeposited: round(done.reduce((x, k) => x + k.lp.deposited, 0)),
      lpReturned: round(done.reduce((x, k) => x + k.lp.returned, 0)),
      lpNetSettled: round(done.reduce((x, k) => x + k.lp.net, 0)),
      lpSettledBattles: done.length,
    },
    markets: markets.reverse(),
  };
}
const round = (x: number) => Math.round(x * 100) / 100;

/** Cached stats (recomputed in the background every 5 min, or every minute while catching up). */
export async function getStats(): Promise<Stats | null> {
  const stale = !cached || Date.now() - Date.parse(cached.updatedAt) > (partial ? PARTIAL_REFRESH_MS : REFRESH_MS);
  if (stale && !computing) {
    computing = compute().then((s) => (cached = s)).finally(() => { computing = null; });
    // A failed background refresh keeps serving the last good copy (and must not be an unhandled rejection).
    computing.catch((e) => console.warn(`[stats] refresh failed: ${(e as Error).message}`));
  }
  if (cached) return cached;
  return null; // first pass still running: the caller says "warming up"
}
