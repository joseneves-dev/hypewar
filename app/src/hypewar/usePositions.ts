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
import { useCallback, useEffect, useRef, useState } from 'react';
import { PublicKey } from '@solana/web3.js';
import { TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { ONCHAIN, PROGRAM_ID, readOnlyClient, yesPrice, type MarketAccount } from './chain';
import type { Side } from './types';
import { readPositions, type ChainPosition, type PositionReaders } from './positions';
import { fetchRealBattles, fetchRemovedBattles } from './realBattles';
import { startPoll } from './poll';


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

/** Every market this site knows (seeded demo markets + real battles), id → market address.
 *  A failed battle list throws: without it real tickets would silently vanish from "My bets". */
async function knownMarkets(): Promise<Record<string, string>> {
  // Removed battles too, so a ticket bought before a battle was taken down stays in My bets.
  const [real, removed] = await Promise.all([fetchRealBattles(), fetchRemovedBattles()]);
  return { ...ONCHAIN, ...Object.fromEntries([...real, ...removed].filter((m) => m.marketPda).map((m) => [m.id, m.marketPda!])) };
}

export function usePositions() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  // Positions belong to the wallet they were read for: switching A → B directly must not show A's while B's read runs.
  const [read, setRead] = useState<{ wallet: string; positions: ChainPosition[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0); // only the latest load may set state (a slow load for a previous wallet must not win)

  const load = useCallback(async () => {
    const me = ++run.current;
    if (!publicKey) { setRead(null); setError(null); return; }
    setLoading(true);
    try {
      const wallet = publicKey.toBase58();
      const readers: PositionReaders = {
        async heldTokens() {
          const held = new Map<string, number>();
          const toks = await connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID });
          for (const t of toks.value) {
            const info = t.account.data.parsed?.info;
            const amt = Number(info?.tokenAmount?.uiAmount ?? 0);
            if (info?.mint && amt > 0) held.set(info.mint, (held.get(info.mint) ?? 0) + amt);
          }
          return held;
        },
        async fetchMarkets(addresses) {
          const out: Record<string, MarketAccount | null> = {};
          for (let i = 0; i < addresses.length; i += 100) { // ≤100 accounts per RPC call
            const chunk = addresses.slice(i, i + 100);
            const accs = await readOnlyClient().program.account.market.fetchMultiple(chunk.map((x) => new PublicKey(x)));
            chunk.forEach((x, k) => { out[x] = (accs[k] as MarketAccount | null) ?? null; });
          }
          return out;
        },
        async recoverPaid(address, a, side) {
          // The claim tx: the balance the token account had before it closed.
          const mint = side === 'a' ? a.yesMint : a.noMint;
          const ata = getAssociatedTokenAddressSync(mint, publicKey);
          // RPC errors throw (the page shows an error and retries) instead of showing a won ticket as a loss.
          const sig = (await connection.getSignaturesForAddress(ata, { limit: 1 }))[0];
          const tx = sig ? await connection.getParsedTransaction(sig.signature, { maxSupportedTransactionVersion: 0 }) : null;
          const pre = tx?.meta?.preTokenBalances?.find((x) => x.mint === mint.toBase58() && x.owner === wallet)?.uiTokenAmount.uiAmount;
          if (typeof pre !== 'number' || pre <= 0) return null;
          setPaid(wallet, address, side, pre);
          return pre;
        },
        price: yesPrice,
      };
      const out = await readPositions({
        programId: PROGRAM_ID, markets: await knownMarkets(), staked: stakedPairs(wallet),
        cost: (m, sd) => getCost(wallet, m, sd), paid: (m, sd) => getPaid(wallet, m, sd),
      }, readers);
      if (me !== run.current) return;
      setRead({ wallet, positions: out });
      setError(null);
    } catch (e) {
      if (me === run.current) setError((e as Error).message);
    } finally {
      if (me === run.current) setLoading(false);
    }
  }, [connection, publicKey]);

  useEffect(() => {
    // Re-read every minute while the tab is visible: a battle settling turns a ticket into "Claim" without a reload.
    const stop = startPoll(() => { load(); }, 60_000);
    const on = () => load();
    window.addEventListener('hw:positions', on);
    return () => { stop(); window.removeEventListener('hw:positions', on); };
  }, [load]);

  const wallet = publicKey?.toBase58() ?? null;
  const positions = read && read.wallet === wallet ? read.positions : null;
  return { positions, loading, error, reload: () => load(), connected: Boolean(publicKey) };
}
