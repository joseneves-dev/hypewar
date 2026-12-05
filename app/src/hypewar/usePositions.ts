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
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { deriveNoMint, deriveYesMint } from '@pm-amm/sdk';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { ONCHAIN, PROGRAM_ID, readOnlyClient, yesPrice, type MarketAccount } from './chain';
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

/** Every market this site knows (seeded demo markets + real battles), id → market address. */
async function knownMarkets(): Promise<Record<string, string>> {
  const real = await fetchRealBattles().catch(() => []);
  return { ...ONCHAIN, ...Object.fromEntries(real.filter((m) => m.marketPda).map((m) => [m.id, m.marketPda!])) };
}

/** Market accounts, ≤100 per request (only for markets the wallet is involved in). */
async function fetchMarkets(addresses: string[]): Promise<Record<string, MarketAccount | null>> {
  const client = readOnlyClient();
  const out: Record<string, MarketAccount | null> = {};
  for (let i = 0; i < addresses.length; i += 100) {
    const chunk = addresses.slice(i, i + 100);
    const accs = await client.program.account.market.fetchMultiple(chunk.map((x) => new PublicKey(x)));
    chunk.forEach((x, k) => { out[x] = (accs[k] as MarketAccount | null) ?? null; });
  }
  return out;
}

export function usePositions() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [positions, setPositions] = useState<ChainPosition[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Few RPC calls, whatever the number of markets (the public devnet RPC rate-limits bursts):
  // outcome-token mints are PDAs of the market, so they're derived locally; ONE call lists every token the
  // wallet holds; market accounts are read only for markets it holds shares in (or bet on from here).
  const load = useCallback(async () => {
    if (!publicKey) return setPositions(null);
    setLoading(true);
    try {
      const wallet = publicKey.toBase58();
      const addresses = await knownMarkets();
      const held = new Map<string, number>(); // mint → amount
      const toks = await connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID });
      for (const t of toks.value) {
        const info = t.account.data.parsed?.info;
        const amt = Number(info?.tokenAmount?.uiAmount ?? 0);
        if (info?.mint && amt > 0.000001) held.set(info.mint, (held.get(info.mint) ?? 0) + amt);
      }
      const mints = Object.fromEntries(Object.entries(addresses).map(([id, addr]) => {
        const pda = new PublicKey(addr);
        return [id, { a: deriveYesMint(PROGRAM_ID, pda).toBase58(), b: deriveNoMint(PROGRAM_ID, pda).toBase58() }];
      }));
      const staked = stakedPairs(wallet);
      const involved = Object.keys(addresses).filter((id) => held.has(mints[id].a) || held.has(mints[id].b) || staked.some(([m]) => m === addresses[id]));
      const accounts = await fetchMarkets(involved.map((id) => addresses[id]));
      const out: ChainPosition[] = [];
      for (const id of involved) {
        const address = addresses[id];
        const a = accounts[address];
        if (!a) continue;
        const p = yesPrice(a);
        const resolved = a.resolved;
        const winner: Side | null = resolved ? (a.winningSide === 1 ? 'a' : 'b') : null;
        for (const side of ['a', 'b'] as Side[]) {
          const amount = held.get(mints[id][side]) ?? 0;
          if (amount > 0) {
            out.push({
              marketId: id, address, side, shares: amount, cost: getCost(wallet, address, side),
              priceSide: p === null ? null : side === 'a' ? p : 1 - p,
              resolved, won: resolved ? winner === side : null, endTs: Number(a.endTs.toString()) * 1000,
            });
            continue;
          }
          // Past ticket: a bet from this browser whose token account is gone (claimed) or empty.
          if (!resolved || !staked.some(([m, sd]) => m === address && sd === side)) continue;
          const won = winner === side;
          let shares = getPaid(wallet, address, side);
          if (shares === null && won) {
            // Recover the paid-out amount from the claim tx: the balance the token account had before closing.
            const mint = side === 'a' ? a.yesMint : a.noMint;
            const ata = getAssociatedTokenAddressSync(mint, publicKey);
            const sig = (await connection.getSignaturesForAddress(ata, { limit: 1 }).catch(() => []))[0];
            const tx = sig ? await connection.getParsedTransaction(sig.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null) : null;
            const pre = tx?.meta?.preTokenBalances?.find((x) => x.mint === mint.toBase58() && x.owner === wallet)?.uiTokenAmount.uiAmount;
            if (typeof pre === 'number' && pre > 0) { shares = pre; setPaid(wallet, address, side, pre); }
          }
          out.push({
            marketId: id, address, side, shares: shares ?? 0, cost: getCost(wallet, address, side),
            priceSide: null, resolved: true, won, endTs: Number(a.endTs.toString()) * 1000, paid: won,
          });
        }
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
    const on = () => load();
    window.addEventListener('hw:positions', on);
    return () => window.removeEventListener('hw:positions', on);
  }, [load]);

  return { positions, loading, error, reload: () => load(), connected: Boolean(publicKey) };
}
