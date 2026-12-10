'use client';
/* pm-AMM on Solana devnet: read-only client, price math (loads the SDK: import it only where the chain is read). */
import { Connection } from '@solana/web3.js';
import { PmAmmClient, i80f48ToNumber, priceFromReserves } from '@pm-amm/sdk';
import { PROGRAM_ID, RPC_URL, USDC_MINT } from './config';

// Constants live in config.ts (no SDK import: the layout and header use them on every page). Re-exported for the
// modules that already load the SDK.
export { API_URL, PROGRAM_ID, RPC_URL, USDC_MINT, explorerAddr, explorerTx } from './config';

/** Read-only client, one per connection (the page's wallet-adapter connection, or a default one). */
const readClients = new WeakMap<Connection, PmAmmClient>();
let defaultConnection: Connection | null = null;
export function readOnlyClient(connection?: Connection): PmAmmClient {
  const conn = connection ?? (defaultConnection ??= new Connection(RPC_URL, 'confirmed'));
  let c = readClients.get(conn);
  if (!c) readClients.set(conn, (c = PmAmmClient.readOnly(conn, PROGRAM_ID, USDC_MINT)));
  return c;
}

export type MarketAccount = NonNullable<Awaited<ReturnType<PmAmmClient['fetchMarket']>>>;

/** L_eff = L0 * sqrt(endTs - t) at time t (seconds). */
export function lEffAt(a: MarketAccount, tSec: number): number {
  return i80f48ToNumber(a.lZero) * Math.sqrt(Math.max(1, Number(a.endTs.toString()) - tSec));
}

/**
 * Current YES price (0..1): P = Phi((reserveNo - reserveYes) / L_eff).
 * Stored reserves are only rescaled when the market accrues, so they match L_eff
 * at lastAccrualTs — price them with that L_eff (the price itself doesn't change
 * between accruals; only liquidity depth does).
 */
export function yesPrice(a: MarketAccount): number | null {
  const l0 = i80f48ToNumber(a.lZero);
  if (!l0) return a.initialPriceBps ? a.initialPriceBps / 10_000 : null;
  const p = priceFromReserves(i80f48ToNumber(a.reserveYes), i80f48ToNumber(a.reserveNo), lEffAt(a, Number(a.lastAccrualTs.toString())));
  return Number.isFinite(p) ? Math.min(0.99, Math.max(0.01, p)) : null;
}
