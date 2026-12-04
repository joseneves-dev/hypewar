'use client';
/*
 * Real positions for the connected wallet across every seeded devnet market:
 * YES/NO outcome-token balances (side a = YES, side b = NO), live value from the
 * pm-AMM price, resolution state, and the stake the wallet paid (tracked locally
 * in the browser when a bet is placed here — the chain doesn't store cost basis).
 */
import { useCallback, useEffect, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, unpackAccount } from '@solana/spl-token';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { ONCHAIN, readOnlyClient, yesPrice, type MarketAccount } from './chain';
import type { Side } from './types';
import { fetchRealBattles } from './realBattles';

export interface ChainPosition {
  marketId: string; // demo battle id
  address: string; // pm-AMM market
  side: Side;
  shares: number; // outcome tokens (1 = 1 mUSDC if it wins)
  cost: number | null; // stake tracked locally; null if unknown (bought elsewhere)
  priceSide: number | null; // current price of this side, 0..1
  resolved: boolean;
  won: boolean | null; // null while unresolved
  endTs: number;
}

/* ── locally tracked stake ── */
const costKey = (wallet: string, market: string, side: Side) => `hw:cost:${wallet}:${market}:${side}`;
export function addCost(wallet: string, market: string, side: Side, usdc: number) {
  try {
    const k = costKey(wallet, market, side);
    localStorage.setItem(k, String((Number(localStorage.getItem(k)) || 0) + usdc));
  } catch { /* storage unavailable */ }
}
function getCost(wallet: string, market: string, side: Side): number | null {
  try {
    const v = localStorage.getItem(costKey(wallet, market, side));
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}
export const refreshPositions = () => window.dispatchEvent(new Event('hw:positions'));

/** Market accounts are shared by everyone — cache them briefly to spare the rate-limited RPC. */
let marketCache: { at: number; data: Record<string, MarketAccount | null>; addr: Record<string, string> } | null = null;
async function loadMarkets(force = false): Promise<{ data: Record<string, MarketAccount | null>; addr: Record<string, string> }> {
  if (!force && marketCache && Date.now() - marketCache.at < 20_000) return marketCache;
  const client = readOnlyClient();
  const data: Record<string, MarketAccount | null> = {};
  // Seeded demo markets + real Twitch battles from the API.
  const real = await fetchRealBattles().catch(() => []);
  const addr: Record<string, string> = { ...ONCHAIN, ...Object.fromEntries(real.filter((m) => m.marketPda).map((m) => [m.id, m.marketPda!])) };
  for (const [id, a] of Object.entries(addr)) {
    const addr_ = a;
    data[id] = await client.fetchMarket(new PublicKey(addr_)).catch(() => null);
  }
  marketCache = { at: Date.now(), data, addr };
  return marketCache;
}

export function usePositions() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [positions, setPositions] = useState<ChainPosition[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    if (!publicKey) return setPositions(null);
    setLoading(true);
    try {
      const { data: markets, addr: addresses } = await loadMarkets(force);
      const entries = Object.entries(markets).filter(([, a]) => a) as [string, MarketAccount][];
      // One RPC call for every YES and NO token account of this wallet.
      const atas = entries.flatMap(([, a]) => [getAssociatedTokenAddressSync(a.yesMint, publicKey), getAssociatedTokenAddressSync(a.noMint, publicKey)]);
      const infos = await connection.getMultipleAccountsInfo(atas);
      const wallet = publicKey.toBase58();
      const out: ChainPosition[] = [];
      entries.forEach(([id, a], i) => {
        const address = addresses[id];
        const p = yesPrice(a);
        const resolved = a.resolved;
        const winner: Side | null = resolved ? (a.winningSide === 1 ? 'a' : a.winningSide === 2 ? 'b' : null) : null;
        (['a', 'b'] as Side[]).forEach((side, j) => {
          const info = infos[i * 2 + j];
          if (!info) return;
          const amount = Number(unpackAccount(atas[i * 2 + j], info).amount) / 1e6;
          if (amount <= 0.000001) return;
          out.push({
            marketId: id, address, side, shares: amount, cost: getCost(wallet, address, side),
            priceSide: p === null ? null : side === 'a' ? p : 1 - p,
            resolved, won: resolved ? winner === side : null, endTs: Number(a.endTs.toString()) * 1000,
          });
        });
      });
      setPositions(out);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [connection, publicKey]);

  useEffect(() => {
    load();
    const on = () => load(true);
    window.addEventListener('hw:positions', on);
    return () => window.removeEventListener('hw:positions', on);
  }, [load]);

  return { positions, loading, error, reload: () => load(true), connected: Boolean(publicKey) };
}
