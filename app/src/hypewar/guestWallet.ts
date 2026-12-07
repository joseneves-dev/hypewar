'use client';
/*
 * Guest wallet: a devnet-only key created in the browser so a fan can bet in seconds without installing
 * Phantom/Solflare. It behaves like any wallet-adapter wallet (signs locally, nothing leaves the browser).
 * TEST MONEY ONLY — the key lives in localStorage; clearing site data loses it. Never use on mainnet.
 */
import {
  BaseSignerWalletAdapter, WalletNotConnectedError, WalletReadyState,
  type TransactionOrVersionedTransaction, type WalletName,
} from '@solana/wallet-adapter-base';
import { Keypair, Transaction, type PublicKey, type TransactionVersion } from '@solana/web3.js';

export const GUEST_WALLET_NAME = 'Hypewar guest (test)' as WalletName<'Hypewar guest (test)'>;
const KEY = 'hypewar:guest-key';

const ICON = 'data:image/svg+xml;base64,' + (typeof btoa === 'function' ? btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ec4899"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs><rect width="32" height="32" rx="8" fill="url(#g)"/><path d="M17 5 9 18h6l-2 9 9-14h-6z" fill="#fff"/></svg>',
) : '');

function loadOrCreate(): Keypair {
  const saved = localStorage.getItem(KEY);
  if (saved) {
    try { return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved) as number[])); } catch { /* corrupt → new key */ }
  }
  const kp = Keypair.generate();
  localStorage.setItem(KEY, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

/** The guest key as the JSON array Phantom/Solflare can import ("Import private key" accepts it). */
export const exportGuestKey = () => (typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null);

export class GuestWalletAdapter extends BaseSignerWalletAdapter<'Hypewar guest (test)'> {
  name = GUEST_WALLET_NAME;
  url = 'https://hypewar.fun';
  icon = ICON;
  supportedTransactionVersions: ReadonlySet<TransactionVersion> = new Set(['legacy', 0] as TransactionVersion[]);
  private kp: Keypair | null = null;
  private _connecting = false;
  readyState = typeof window === 'undefined' ? WalletReadyState.Unsupported : WalletReadyState.Loadable;

  get publicKey(): PublicKey | null { return this.kp?.publicKey ?? null; }
  get connecting() { return this._connecting; }

  async connect(): Promise<void> {
    // Always (re-)announce: the provider may subscribe after an earlier connect() and must still hear it.
    if (this.kp) { this.emit('connect', this.kp.publicKey); return; }
    this._connecting = true;
    try {
      this.kp = loadOrCreate();
      this.emit('connect', this.kp.publicKey);
    } finally {
      this._connecting = false;
    }
  }

  async disconnect(): Promise<void> {
    this.kp = null;
    this.emit('disconnect');
  }

  async signTransaction<T extends TransactionOrVersionedTransaction<this['supportedTransactionVersions']>>(tx: T): Promise<T> {
    if (!this.kp) throw new WalletNotConnectedError();
    if (tx instanceof Transaction) tx.partialSign(this.kp);
    else tx.sign([this.kp]);
    return tx;
  }
}

/** In-app browsers (X, Instagram, Facebook, TikTok…) keep their own storage, separate from Safari/Chrome, and may
 *  clear it: a guest key created there can be gone when the fan comes back in their normal browser. */
export const inAppBrowser = () =>
  typeof navigator !== 'undefined' && /Twitter|FBAN|FBAV|Instagram|TikTok|musical_ly|Line\/|; wv\)/i.test(navigator.userAgent);
