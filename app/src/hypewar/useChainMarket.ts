'use client';
import { useCallback, useEffect, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { useConnection } from '@solana/wallet-adapter-react';
import { ONCHAIN, readOnlyClient, yesPrice, type MarketAccount } from './chain';
import type { Market } from './types';
import { startPoll } from './poll';

/**
 * Live pm-AMM state for a battle's devnet market (its market PDA, or the ONCHAIN address of an early demo id).
 * Polls every `ms` while the tab is visible (default 10 s — the public devnet RPC rate-limits; null = until one read works).
 * Returns the market with priceA replaced by the on-chain price when available.
 */
export function useChainMarket(m: Market | undefined, ms: number | null = 10_000) {
  const { connection } = useConnection();
  const address = m ? (ONCHAIN[m.id] ?? (m.real ? m.marketPda : undefined)) : undefined;
  const [account, setAccount] = useState<MarketAccount | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Re-read the market from chain; returns the fresh account (null on failure). */
  const refresh = useCallback(async (): Promise<MarketAccount | null> => {
    if (!address) return null;
    try {
      const a = await readOnlyClient(connection).fetchMarket(new PublicKey(address));
      setAccount(a);
      setError(null);
      return a;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, [address, connection]);

  useEffect(() => {
    if (!address) return;
    // null: one good read is enough (a settled price doesn't move), but a failed one (429) is retried every 30 s.
    return startPoll((stop) => { void refresh().then((a) => { if (a && ms === null) stop(); }); }, ms ?? 30_000);
  }, [address, ms, refresh]);

  const price = account ? yesPrice(account) : null;
  const market = m && price !== null && !m.picksClosed ? { ...m, priceA: price, marketPda: address } : m && address ? { ...m, marketPda: address } : m;
  return { market, address, account, onchain: Boolean(address), live: price !== null, error, refresh };
}
