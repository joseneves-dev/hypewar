'use client';
/* pm-AMM on Solana devnet: constants, read-only client, price math. */
import { Buffer } from 'buffer';
import { Connection, PublicKey } from '@solana/web3.js';
import { PmAmmClient, i80f48ToNumber, priceFromReserves } from '@pm-amm/sdk';

// The SDK and web3.js expect Node's Buffer in the browser.
if (typeof window !== 'undefined' && !(window as unknown as { Buffer?: unknown }).Buffer) {
  (window as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}

export const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com';
/** The pages call this site's /api/hw, whose server forwards to the API (app/app/api/hw, src/hypewar/apiProxy.ts). */
export const API_URL = '/api/hw';
export const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
export const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ'); // devnet mock USDC, 6 dp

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

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
