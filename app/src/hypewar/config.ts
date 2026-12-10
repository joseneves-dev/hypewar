/*
 * Site constants: RPC, API path, program and mint addresses, explorer links. No pm-AMM SDK or Anchor here, so the
 * root layout and header (wallet providers, wallet button) can import them without shipping the SDK on every page.
 * The SDK-backed helpers live in chain.ts, which re-exports these.
 */
import { Buffer } from 'buffer';
import { PublicKey } from '@solana/web3.js';

// web3.js, spl-token and the SDK expect Node's Buffer in the browser.
if (typeof window !== 'undefined' && !(window as unknown as { Buffer?: unknown }).Buffer) {
  (window as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}

export const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com';
/** The pages call this site's /api/hw, whose server forwards to the API (app/app/api/hw, src/hypewar/apiProxy.ts). */
export const API_URL = '/api/hw';
export const PROGRAM_ID = new PublicKey('GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y');
export const USDC_MINT = new PublicKey('3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ'); // devnet mock USDC, 6 dp

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
