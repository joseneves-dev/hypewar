// Public traction numbers, read from Solana (not from our DB), so anyone can check them on Explorer.
// For every real battle's pm-AMM market: every transaction that touched it, classified by the signer's
// mUSDC balance change — spent = a bet (volume), received before the end = a sale, after = a claim.
// The resolver wallet (market creator / LP / resolver) is excluded from users and volume.
import { PublicKey, type ParsedTransactionWithMeta, type TokenBalance } from "@solana/web3.js";
import { config } from "./config.js";
import { pool } from "./db.js";
import { connection, resolverClient, withTimeout } from "./solana.js";
import { classifyTx, tradingEndOf } from "./outcome.js";

const FEE = 0.02; // pm-AMM swap fee (half protocol, half market creator)
const REFRESH_MS = 5 * 60_000;
/** A pass that hit the rate limit is retried sooner so the numbers fill in. */
const PARTIAL_REFRESH_MS = 60_000;
let partial = false;

export interface MarketStats {
  id: string; kind: string; title: string; market: string; status: string; outcome: string | null; resolveSig: string | null;
  trades: number; wallets: number; volume: number; claims: number; paidOut: number;
  /** Liquidity provider (the resolver wallet): mUSDC put in, taken back (residuals + winnings, creator fees), net. */
  lp: { deposited: number; returned: number; net: number; recovered: boolean };
}
export interface Stats {
  updatedAt: string; network: "devnet"; programId: string; mint: string;
  totals: { battles: number; settled: number; live: number; trades: number; wallets: number; volume: number; feesEst: number; claims: number; paidOut: number; faucetWallets: number; lpDeposited: number; lpReturned: number; lpNetSettled: number };
  markets: MarketStats[];
}

let cached: Stats | null = null;
let computing: Promise<Stats> | null = null;

const mint = config.collateralMint.toBase58();
/** mUSDC change for `owner` in one transaction (UI units). */
function usdcDelta(tx: ParsedTransactionWithMeta, owner: string): number {
  const sum = (bals: TokenBalance[] | null | undefined) =>
    (bals ?? []).filter((b) => b.mint === mint && b.owner === owner).reduce((s, b) => s + Number(b.uiTokenAmount.uiAmount ?? 0), 0);
  return sum(tx.meta?.postTokenBalances) - sum(tx.meta?.preTokenBalances);
}

/** Transactions never change: keep each one's (signer, mUSDC change, time) so refreshes only read new ones. */
const txCache = new Map<string, { signer: string | undefined; d: number; dRes: number; blockTime: number }>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** One transaction at a time, paced, with backoff on 429 (the public devnet RPC limits batch reads). */
async function readTx(sig: string, resolver: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(attempt ? 1500 * 2 ** attempt : 250); // leave RPC headroom for the worker and market creation
    try {
      const tx = await withTimeout(connection.getParsedTransaction(sig, { maxSupportedTransactionVersion: 0 }), 20_000, "transaction");
      if (!tx) return null;
      const signer = tx.transaction.message.accountKeys.find((k) => k.signer)?.pubkey.toBase58();
      const v = { signer, d: signer ? usdcDelta(tx, signer) : 0, dRes: usdcDelta(tx, resolver), blockTime: tx.blockTime ?? 0 };
      txCache.set(sig, v);
      return v;
    } catch (e) {
      if (!/429|too many/i.test(String((e as Error).message))) throw e;
    }
  }
  throw new Error("RPC rate limit — stats will retry on the next refresh");
}

/** Every successful signature on a market, paged with `before` (1000 a page) and, after the first pass, only
 *  the new ones (`until` the newest we've seen). */
const sigsByMarket = new Map<string, { newest?: string; list: string[] }>();
async function marketSigs(pda: string): Promise<string[]> {
  const known = sigsByMarket.get(pda) ?? { list: [] };
  const fresh: string[] = [];
  let before: string | undefined;
  for (;;) {
    const page = await withTimeout(connection.getSignaturesForAddress(new PublicKey(pda), { limit: 1000, before, until: known.newest }), 30_000, "signatures");
    fresh.push(...page.filter((s) => !s.err).map((s) => s.signature));
    if (page.length < 1000) break;
    before = page[page.length - 1].signature;
  }
  const next = { newest: fresh[0] ?? known.newest, list: [...fresh, ...known.list] };
  sigsByMarket.set(pda, next);
  return next.list;
}

async function compute(): Promise<Stats> {
  const resolver = (await resolverClient()).kp.publicKey.toBase58();
  const { rows } = await pool.query<{ id: string; kind: string; title: string; market_pda: string; status: string; start_ts: Date; end_ts: Date; outcome: string | null; resolve_sig: string | null; lp_recovered_at: Date | null }>(
    `SELECT m.id, m.kind, m.title, m.market_pda, m.status, m.start_ts, m.end_ts, r.outcome, r.resolve_sig, r.lp_recovered_at
     FROM markets m LEFT JOIN resolutions r ON r.market_id = m.id WHERE m.market_pda IS NOT NULL AND m.status <> 'draft' ORDER BY m.id`);
  const allWallets = new Set<string>();
  let anyThrottled = false;
  const markets: MarketStats[] = [];
  for (const m of rows) {
    // One market failing (RPC limits) must not sink the whole page: keep what we know and carry on.
    let ok: string[];
    try {
      ok = await marketSigs(m.market_pda);
    } catch (e) {
      console.warn(`[stats] market ${m.id}: ${(e as Error).message}`);
      ok = [...(sigsByMarket.get(m.market_pda)?.list ?? [])];
    }
    // No trading is possible after the on-chain trading end: anything received after it is a claim.
    const tradingEnd = tradingEndOf(m);
    const wallets = new Set<string>();
    let trades = 0, volume = 0, claims = 0, paidOut = 0, lpIn = 0, lpOut = 0;
    let throttled = false;
    for (const sig of ok) {
      let seen = txCache.get(sig) ?? null;
      if (!seen && !throttled) {
        // Rate-limited: stop reading this market for this pass (what's cached still counts) and carry on with
        // the others — the next pass picks up where this one stopped, since every read transaction is cached.
        try { seen = await readTx(sig, resolver); } catch (e) { throttled = true; console.warn(`[stats] market ${m.id}: ${(e as Error).message}`); }
      }
      if (!seen) continue;
      const { signer, d, dRes, blockTime } = seen;
      if (dRes < -1e-6) lpIn += -dRes; else if (dRes > 1e-6) lpOut += dRes; // the LP/creator side of every tx
      if (!signer || signer === resolver) continue;
      const kind = classifyTx(d, blockTime, tradingEnd);
      if (kind === 'none') continue;
      wallets.add(signer);
      if (kind === 'claim') { claims++; paidOut += d; }
      else { trades++; volume += Math.abs(d); } // bet, or shares sold back while trading was open
    }
    if (throttled) anyThrottled = true;
    wallets.forEach((w) => allWallets.add(w));
    markets.push({ id: m.id, kind: m.kind, title: m.title, market: m.market_pda, status: m.status, outcome: m.outcome, resolveSig: m.resolve_sig, trades, wallets: wallets.size, volume: round(volume), claims, paidOut: round(paidOut), lp: { deposited: round(lpIn), returned: round(lpOut), net: round(lpOut - lpIn), recovered: Boolean(m.lp_recovered_at) } });
  }
  partial = anyThrottled;
  const faucet = await pool.query<{ n: string }>("SELECT count(DISTINCT wallet) AS n FROM faucet_claims WHERE musdc OR sol");
  const sum = (k: "trades" | "volume" | "claims" | "paidOut") => markets.reduce((s, x) => s + x[k], 0);
  const volume = round(sum("volume"));
  return {
    updatedAt: new Date().toISOString(), network: "devnet", programId: config.pmAmmProgramId.toBase58(), mint,
    totals: {
      battles: markets.length, settled: markets.filter((x) => x.status === "resolved").length, live: markets.filter((x) => x.status === "open").length,
      trades: sum("trades"), wallets: allWallets.size, volume, feesEst: round(volume * FEE), claims: sum("claims"), paidOut: round(sum("paidOut")),
      faucetWallets: Number(faucet.rows[0]?.n ?? 0),
      lpDeposited: round(markets.reduce((x, k) => x + k.lp.deposited, 0)),
      lpReturned: round(markets.reduce((x, k) => x + k.lp.returned, 0)),
      lpNetSettled: round(markets.filter((k) => k.lp.recovered).reduce((x, k) => x + k.lp.net, 0)),
    },
    markets: markets.reverse(),
  };
}
const round = (x: number) => Math.round(x * 100) / 100;

/** Cached stats (recomputed in the background every 5 min; the first call waits for one pass). */
export async function getStats(): Promise<Stats | null> {
  const stale = !cached || Date.now() - Date.parse(cached.updatedAt) > (partial ? PARTIAL_REFRESH_MS : REFRESH_MS);
  if (stale && !computing) {
    computing = compute().then((s) => (cached = s)).finally(() => { computing = null; });
    // A failed background refresh keeps serving the last good copy (and must not be an unhandled rejection).
    computing.catch((e) => console.warn(`[stats] refresh failed: ${(e as Error).message}`));
  }
  if (cached) return cached;
  return null; // first pass still running (it reads every market from Solana): the caller says "warming up"
}
