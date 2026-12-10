'use client';
/* "Play now": switch to the in-browser guest wallet (devnet test key) and fund it from the faucet. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { USDC_MINT } from './config';
import { requestTestFunds } from './faucet';
import { GUEST_WALLET_NAME } from './guestWallet';

export function usePlayNow() {
  const { select, wallet, connected } = useWallet();
  const [want, setWant] = useState(false);
  useEffect(() => {
    if (want && wallet?.adapter.name === GUEST_WALLET_NAME && !connected) {
      // autoConnect normally connects a newly selected wallet; this is a fallback once the provider is listening.
      const a = wallet.adapter;
      setTimeout(() => { if (!a.connected) a.connect().catch(() => {}); }, 300);
      setWant(false);
    }
  }, [want, wallet, connected]);
  return useCallback(() => { setWant(true); select(GUEST_WALLET_NAME); }, [select]);
}

export const isGuest = (name?: string | null) => name === GUEST_WALLET_NAME;

/** The last automatic-funding state, for a bet slip opened after it started (the event only reaches slips already on
 *  screen: tap "Play now" on the home page, open a battle, and the slip must still know the funds are on their way). */
let fundingState: string | null = null;
export const guestFundingState = () => fundingState;

/**
 * Mounted once (in the providers): when the guest wallet connects with no mUSDC, claim the faucet for it
 * (1,000 test mUSDC + SOL for fees). Emits `hw:guest-funding` (detail: 'start' | 'done' | 'error').
 */
export function GuestAutoFund() {
  const { connection } = useConnection();
  const { publicKey, wallet, connected } = useWallet();
  const tried = useRef(new Set<string>());
  useEffect(() => {
    if (!connected || !publicKey || !isGuest(wallet?.adapter.name)) return;
    const key = publicKey.toBase58();
    if (tried.current.has(key) || localStorage.getItem(`hypewar:guest-funded:${key}`)) return;
    tried.current.add(key);
    const say = (detail: string) => { fundingState = detail; window.dispatchEvent(new CustomEvent('hw:guest-funding', { detail })); };
    (async () => {
      const bal = await connection.getTokenAccountBalance(getAssociatedTokenAddressSync(USDC_MINT, publicKey)).then((r) => r.value.uiAmount ?? 0).catch(() => 0);
      if (bal >= 1) { localStorage.setItem(`hypewar:guest-funded:${key}`, '1'); return; }
      say('start');
      const r = await requestTestFunds(key).catch(() => null);
      // ok without mUSDC (e.g. the house ran out of test money) or without SOL (a new guest wallet has none, so it
      // couldn't pay a single fee) is not a success: say so instead of a silent "done". The slip then offers the button.
      const solOk = r?.body.sol !== false || Boolean(r?.body.notes?.some((n) => /enough SOL/i.test(n)));
      if (r?.ok && r.body.musdc !== false && solOk) {
        localStorage.setItem(`hypewar:guest-funded:${key}`, '1');
        setTimeout(() => { window.dispatchEvent(new Event('hw:balance')); say('done'); }, 1500);
      } else { if (r?.ok) window.dispatchEvent(new Event('hw:balance')); say('error'); }
    })();
  }, [connected, publicKey, wallet, connection]);
  return null;
}
