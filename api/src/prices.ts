// On-chain YES prices for many pm-AMM markets in one API call (cached), so the
// frontend doesn't hit the rate-limited devnet RPC once per card.
import { readFileSync } from "node:fs";
import { PublicKey } from "@solana/web3.js";
import { PmAmmClient, i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk";
import { config } from "./config.js";
import { connection } from "./solana.js";
import { pool } from "./db.js";

/** Demo markets (written by scripts/seed-markets.ts) — the only non-DB markets we price. */
const DEMO = new Set<string>(Object.values(JSON.parse(readFileSync(new URL("./demo-markets.json", import.meta.url), "utf8")) as Record<string, string>));
let known: { at: number; set: Set<string> } | null = null;
/** Market addresses this API will look up: real battles in the DB + demo markets (refreshed every 30 s). */
export async function knownMarkets(): Promise<Set<string>> {
  if (known && Date.now() - known.at < 30_000) return known.set;
  const { rows } = await pool.query<{ market_pda: string }>("SELECT market_pda FROM markets WHERE market_pda IS NOT NULL");
  known = { at: Date.now(), set: new Set([...DEMO, ...rows.map((r) => r.market_pda)]) };
  return known.set;
}

const TTL_MS = 30_000;
const cache = new Map<string, { at: number; p: number | null; resolved: boolean }>();
const client = PmAmmClient.readOnly(connection, config.pmAmmProgramId, config.collateralMint);

type Account = NonNullable<Awaited<ReturnType<PmAmmClient["fetchMarket"]>>>;

/** P(YES) = Φ((reserveNo − reserveYes) / L_eff) with L_eff at lastAccrualTs (same as the app). */
export function yesPrice(a: Account): number | null {
  const l0 = i80f48ToNumber(a.lZero);
  if (!l0) return a.initialPriceBps ? a.initialPriceBps / 10_000 : null;
  const lEff = l0 * Math.sqrt(Math.max(1, Number(a.endTs.toString()) - Number(a.lastAccrualTs.toString())));
  const p = priceFromReserves(i80f48ToNumber(a.reserveYes), i80f48ToNumber(a.reserveNo), lEff);
  return Number.isFinite(p) ? Math.min(0.99, Math.max(0.01, p)) : null;
}

export async function pricesFor(addresses: string[]): Promise<Record<string, { p: number | null; resolved: boolean }>> {
  const out: Record<string, { p: number | null; resolved: boolean }> = {};
  for (const addr of addresses) {
    const hit = cache.get(addr);
    if (hit && Date.now() - hit.at < TTL_MS) {
      out[addr] = { p: hit.p, resolved: hit.resolved };
      continue;
    }
    try {
      const a = await client.fetchMarket(new PublicKey(addr));
      const v = { at: Date.now(), p: a ? yesPrice(a) : null, resolved: Boolean(a?.resolved) };
      cache.set(addr, v);
      out[addr] = { p: v.p, resolved: v.resolved };
    } catch {
      out[addr] = { p: hit?.p ?? null, resolved: hit?.resolved ?? false };
    }
  }
  return out;
}
