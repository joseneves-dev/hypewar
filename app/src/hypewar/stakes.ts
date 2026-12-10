/* Locally tracked stakes (the chain doesn't store what a wallet paid) and the "positions changed" signal. No Solana
 * imports: the bet slip records a stake without loading the positions reader. */
import type { Side } from './types';

export const costKey = (wallet: string, market: string, side: Side) => `hw:cost:${wallet}:${market}:${side}`;
export function addCost(wallet: string, market: string, side: Side, usdc: number) {
  try {
    const k = costKey(wallet, market, side);
    localStorage.setItem(k, String((Number(localStorage.getItem(k)) || 0) + usdc));
  } catch { /* storage unavailable */ }
}

/** Fire after any action that changes positions (picks, claims): usePositions re-reads. */
export const refreshPositions = () => window.dispatchEvent(new Event('hw:positions'));
