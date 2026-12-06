'use client';
import { useMemo } from 'react';
import { AnchorProvider } from '@anchor-lang/core';
import { useAnchorWallet, useConnection } from '@solana/wallet-adapter-react';
import { PmAmmClient, estimateSwapOutput, i80f48ToNumber } from '@pm-amm/sdk';
import { PROGRAM_ID, USDC_MINT, lEffAt, type MarketAccount } from './chain';
import type { Side } from './types';

/** pm-AMM client that signs with the connected wallet (null when no wallet). */
export function usePmAmm(): PmAmmClient | null {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  return useMemo(() => {
    if (!wallet) return null;
    const provider = new AnchorProvider(connection, wallet, { commitment: 'confirmed' });
    return PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  }, [connection, wallet]);
}

const SLIPPAGE = 0.03;

/**
 * Quote for buying `side` with `usdc` (human units): expected outcome tokens and a
 * minimum-out with 3% (SLIPPAGE) tolerance, both in raw 6-dp units. The SDK math is
 * fee-unaware, so the 2% fee is taken off the input first.
 */
export function quoteBuy(a: MarketAccount, side: Side, usdc: number) {
  const amountIn = Math.round(usdc * 1e6);
  // The swap accrues first: reserves scale from L_eff(lastAccrualTs) to L_eff(now).
  const lLast = lEffAt(a, Number(a.lastAccrualTs.toString()));
  const lNow = lEffAt(a, Date.now() / 1000);
  const k = lLast > 0 ? lNow / lLast : 1;
  const q = estimateSwapOutput(i80f48ToNumber(a.reserveYes) * k, i80f48ToNumber(a.reserveNo) * k, lNow, amountIn * 0.98, side === 'a' ? 'yes' : 'no');
  const out = Number.isFinite(q.output) && q.output > 0 ? q.output : 0;
  return { amountIn, sharesRaw: out, minOut: Math.floor(out * (1 - SLIPPAGE)), priceImpact: q.priceImpact };
}
