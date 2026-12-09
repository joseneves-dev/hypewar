// On-chain YES prices for many pm-AMM markets in one API call (cached), so the
// frontend doesn't hit the rate-limited devnet RPC once per card.
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import { PmAmmClient, i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk";
import { config } from "./config.js";
import { connection } from "./solana.js";
import { pool } from "./db.js";

/** Demo markets (devnet markets seeded for the early demo battles, same list as app/src/hypewar/onchain.json) —
 *  the only non-DB markets we price. */
const DEMO = new Set<string>(Object.values(JSON.parse(readFileSync(new URL("./demo-markets.json", import.meta.url), "utf8")) as Record<string, string>));
let known: { at: number; set: Set<string> } | null = null;
/** Market addresses this API will look up: real battles in the DB + demo markets (refreshed every 30 s). */
export async function knownMarkets(): Promise<Set<string>> {
  if (known && Date.now() - known.at < 30_000) return known.set;
  const { rows } = await pool.query<{ market_pda: string }>("SELECT market_pda FROM markets WHERE market_pda IS NOT NULL");
  known = { at: Date.now(), set: new Set([...DEMO, ...rows.map((r) => r.market_pda)]) };
  return known.set;
}

const TTL_MS = 60_000;
const cache = new Map<string, { at: number; p: number | null; resolved: boolean }>();
const client = PmAmmClient.readOnly(connection, config.pmAmmProgramId, config.collateralMint);

type Account = NonNullable<Awaited<ReturnType<PmAmmClient["fetchMarket"]>>>;

/** P(YES) = Φ((reserveNo − reserveYes) / L_eff) with L_eff at lastAccrualTs (same as the app). */
function yesPrice(a: Account): number | null {
  const l0 = i80f48ToNumber(a.lZero);
  if (!l0) return a.initialPriceBps ? a.initialPriceBps / 10_000 : null;
  const lEff = l0 * Math.sqrt(Math.max(1, Number(a.endTs.toString()) - Number(a.lastAccrualTs.toString())));
  const p = priceFromReserves(i80f48ToNumber(a.reserveYes), i80f48ToNumber(a.reserveNo), lEff);
  return Number.isFinite(p) ? Math.min(0.99, Math.max(0.01, p)) : null;
}

/** Drop a market's cached price (after the house traded on it), so the next request reads the new one. */
export function forgetPrice(addr: string): void { cache.delete(addr); }

/** A Market account's fields, or null when the account is missing or isn't a pm-AMM Market. */
function decodeMarket(data: Buffer | undefined): Account | null {
  if (!data) return null;
  try { return client.program.coder.accounts.decode("market", data) as Account; } catch { return null; }
}

/** The chain read in progress: requests arriving while it runs wait for it instead of each reading the same accounts
 *  (they share the rate-limited public RPC with the worker's memos and resolves). */
let refreshing: Promise<void> | null = null;

export async function pricesFor(addresses: string[]): Promise<Record<string, { p: number | null; resolved: boolean }>> {
  const out: Record<string, { p: number | null; resolved: boolean }> = {};
  if (refreshing) await refreshing.catch(() => {});
  const stale = addresses.filter((addr) => { const hit = cache.get(addr); return !hit || Date.now() - hit.at >= TTL_MS; });
  if (stale.length) {
    const run = refresh(stale);
    refreshing = run;
    try { await run; } finally { if (refreshing === run) refreshing = null; }
  }
  for (const addr of addresses) { const hit = cache.get(addr); out[addr] = { p: hit?.p ?? null, resolved: hit?.resolved ?? false }; }
  return out;
}

async function refresh(stale: string[]): Promise<void> {
  // One getMultipleAccounts per 100 markets (a call per market got the API rate-limited by the devnet RPC).
  for (let i = 0; i < stale.length; i += 100) {
    const chunk = stale.slice(i, i + 100);
    try {
      // Raw reads, decoded one by one: Anchor's fetchMultiple throws for the whole batch when a single account doesn't
      // decode as a Market, which left every card in that batch at the 50/50 default on the home page.
      const infos = await connection.getMultipleAccountsInfo(chunk.map((x) => new PublicKey(x)));
      const bad = chunk.filter((_, k) => infos[k] && !decodeMarket(infos[k]!.data));
      if (bad.length) console.warn(`[prices] ${bad.length} account(s) aren't pm-AMM markets: ${bad.slice(0, 3).join(", ")}`);
      chunk.forEach((addr, k) => {
        const a = decodeMarket(infos[k]?.data);
        cache.set(addr, { at: Date.now(), p: a ? yesPrice(a) : null, resolved: Boolean(a?.resolved) });
      });
    } catch (e) {
      console.warn(`[prices] batch read failed: ${(e as Error).message.slice(0, 120)}`); // keep the last cached values
    }
  }
}
