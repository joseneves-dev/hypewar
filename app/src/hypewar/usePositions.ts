'use client';
/*
 * Real positions for the connected wallet across every seeded devnet market:
 * YES/NO outcome-token balances (side a = YES, side b = NO), live value from the
 * pm-AMM price, resolution state, and the stake the wallet paid (tracked locally
 * in the browser when a bet is placed here — the chain doesn't store cost basis).
 *
 * History: claiming burns the winning shares and closes the token accounts, so a paid-out
 * ticket has no balance left to read. Bets placed from this browser (stake records) are kept
 * as past tickets; the amount paid is saved at claim time, or recovered once from the claim
 * transaction on Solana (the token account's last balance before it closed) and cached.
 */
import { useCallback, useEffect, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, unpackAccount } from '@solana/spl-token';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { ONCHAIN, readOnlyClient, yesPrice, type MarketAccount } from './chain';
import type { Side } from './types';
import { fetchRealBattles } from './realBattles';

interface ChainPosition {
  marketId: string; // demo battle id
  address: string; // pm-AMM market
  side: Side;
  shares: number; // outcome tokens (1 = 1 mUSDC if it wins)
  cost: number | null; // stake tracked locally; null if unknown (bought elsewhere)
  priceSide: number | null; // current price of this side, 0..1
  resolved: boolean;
  won: boolean | null; // null while unresolved
  endTs: number;
  paid?: boolean; // winnings already claimed (shares burned) — a past ticket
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
/** Stake records of this wallet: [market address, side] pairs this browser bet on. */
function stakedPairs(wallet: string): [string, Side][] {
  const out: [string, Side][] = [];
  try {
    const prefix = `hw:cost:${wallet}:`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(prefix)) continue;
      const [market, side] = k.slice(prefix.length).split(':');
      if (market && (side === 'a' || side === 'b')) out.push([market, side]);
    }
  } catch { /* storage unavailable */ }
  return out;
}
const paidKey = (wallet: string, market: string, side: Side) => `hw:paid:${wallet}:${market}:${side}`;
/** Remember how many winning shares were paid out (call right before claiming). */
export function setPaid(wallet: string, market: string, side: Side, shares: number) {
  try { localStorage.setItem(paidKey(wallet, market, side), String(shares)); } catch { /* storage unavailable */ }
}
function getPaid(wallet: string, market: string, side: Side): number | null {
  try {
    const v = localStorage.getItem(paidKey(wallet, market, side));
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
  // Batched (≤100 accounts per call): one request per market got rate-limited by the public devnet RPC once
  // there were 100+ markets, and every failed read silently hid that market's bets.
  const ids = Object.keys(addr);
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const accs = await client.program.account.market.fetchMultiple(chunk.map((id) => new PublicKey(addr[id])));
    chunk.forEach((id, k) => { data[id] = (accs[k] as MarketAccount | null) ?? null; });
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
      const infos: Awaited<ReturnType<typeof connection.getMultipleAccountsInfo>> = [];
      for (let i = 0; i < atas.length; i += 100) infos.push(...(await connection.getMultipleAccountsInfo(atas.slice(i, i + 100))));
      const wallet = publicKey.toBase58();
      const out: ChainPosition[] = [];
      entries.forEach(([id, a], i) => {
        const address = addresses[id];
        const p = yesPrice(a);
        const resolved = a.resolved;
        const winner: Side | null = resolved ? (a.winningSide === 1 ? 'a' : 'b') : null;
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
      // Past tickets: bets from this browser whose token account is gone (claimed) or empty.
      for (const [address, side] of stakedPairs(wallet)) {
        if (out.some((p) => p.address === address && p.side === side)) continue;
        const entry = entries.find(([id]) => addresses[id] === address);
        if (!entry) continue;
        const [id, a] = entry;
        if (!a.resolved) continue;
        const won = (a.winningSide === 1 ? 'a' : 'b') === side;
        let shares = getPaid(wallet, address, side);
        if (shares === null && won) {
          // Recover the paid-out amount from the claim tx: the balance the token account had before closing.
          const mint = side === 'a' ? a.yesMint : a.noMint;
          const ata = getAssociatedTokenAddressSync(mint, publicKey);
          const sig = (await connection.getSignaturesForAddress(ata, { limit: 1 }).catch(() => []))[0];
          const tx = sig ? await connection.getParsedTransaction(sig.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null) : null;
          const pre = tx?.meta?.preTokenBalances?.find((b) => b.mint === mint.toBase58() && b.owner === wallet)?.uiTokenAmount.uiAmount;
          if (typeof pre === 'number' && pre > 0) { shares = pre; setPaid(wallet, address, side, pre); }
        }
        out.push({
          marketId: id, address, side, shares: shares ?? 0, cost: getCost(wallet, address, side),
          priceSide: null, resolved: true, won, endTs: Number(a.endTs.toString()) * 1000, paid: won,
        });
      }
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
