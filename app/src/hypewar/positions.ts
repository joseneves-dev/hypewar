/*
 * The wallet's positions across every market the site knows — pure logic, no React, no browser storage.
 * RPC access is passed in (`PositionReaders`), so tests can count calls and simulate failures.
 *
 * Cost does not grow with the number of markets (the public devnet RPC rate-limits bursts):
 *  - outcome-token mints are PDAs of the market → derived locally, no RPC;
 *  - ONE call lists every token the wallet holds;
 *  - market accounts are read only for markets the wallet holds shares in (or bet on from this browser).
 * Read failures are thrown, never turned into "no positions" (an empty "My bets" must mean no bets).
 */
import { PublicKey } from '@solana/web3.js';
import { deriveNoMint, deriveYesMint } from '@pm-amm/sdk';
import type { MarketAccount } from './chain';
import type { Side } from './types';

export interface ChainPosition {
  marketId: string; // battle id
  address: string; // pm-AMM market
  side: Side;
  shares: number; // outcome tokens (1 = 1 mUSDC if it wins)
  cost: number | null; // stake tracked locally; null if unknown (bought elsewhere)
  priceSide: number | null; // current price of this side, 0..1
  resolved: boolean;
  won: boolean | null; // null while unresolved
  endTs: number;
  paid?: boolean; // winnings already claimed (shares burned) — a past ticket
  paidUnknown?: boolean; // claimed, but the amount couldn't be recovered from the claim transaction
}

export interface PositionReaders {
  /** Every token the wallet holds: mint (base58) → amount. One RPC call. */
  heldTokens(): Promise<Map<string, number>>;
  /** Market accounts by address (null = not found). Throws on RPC failure. */
  fetchMarkets(addresses: string[]): Promise<Record<string, MarketAccount | null>>;
  /** Paid-out shares of a claimed winning ticket, recovered from its claim transaction (null if unknown). */
  recoverPaid(address: string, market: MarketAccount, side: Side): Promise<number | null>;
  /** Current YES price of a market (0..1), or null. */
  price(market: MarketAccount): number | null;
}

export interface PositionInput {
  programId: PublicKey;
  /** battle id → market address */
  markets: Record<string, string>;
  /** [market address, side] pairs this browser bet on */
  staked: [string, Side][];
  cost(address: string, side: Side): number | null;
  paid(address: string, side: Side): number | null;
}

export async function readPositions(input: PositionInput, rpc: PositionReaders): Promise<ChainPosition[]> {
  const held = await rpc.heldTokens();
  const mints: Record<string, Record<Side, string>> = {};
  for (const [id, addr] of Object.entries(input.markets)) {
    const pda = new PublicKey(addr);
    mints[id] = { a: deriveYesMint(input.programId, pda).toBase58(), b: deriveNoMint(input.programId, pda).toBase58() };
  }
  const isStaked = (address: string, side?: Side) => input.staked.some(([m, s]) => m === address && (side === undefined || s === side));
  const involved = Object.keys(input.markets).filter((id) => held.has(mints[id].a) || held.has(mints[id].b) || isStaked(input.markets[id]));
  if (!involved.length) return [];
  const accounts = await rpc.fetchMarkets(involved.map((id) => input.markets[id]));

  const out: ChainPosition[] = [];
  for (const id of involved) {
    const address = input.markets[id];
    const a = accounts[address];
    if (!a) continue;
    const p = rpc.price(a);
    const endTs = Number(a.endTs.toString()) * 1000;
    const winner: Side | null = a.resolved ? (a.winningSide === 1 ? 'a' : 'b') : null;
    for (const side of ['a', 'b'] as Side[]) {
      const shares = held.get(mints[id][side]) ?? 0;
      if (shares > 0.000001) {
        out.push({
          marketId: id, address, side, shares, cost: input.cost(address, side),
          priceSide: p === null ? null : side === 'a' ? p : 1 - p,
          resolved: a.resolved, won: a.resolved ? winner === side : null, endTs,
        });
        continue;
      }
      // Past ticket: a bet from this browser whose token account is gone (claimed) or empty.
      if (!a.resolved || !isStaked(address, side)) continue;
      const won = winner === side;
      const paidShares = input.paid(address, side) ?? (won ? await rpc.recoverPaid(address, a, side) : null);
      out.push({
        marketId: id, address, side, shares: paidShares ?? 0, cost: input.cost(address, side),
        priceSide: null, resolved: true, won, endTs, paid: won, ...(won && paidShares === null ? { paidUnknown: true } : {}),
      });
    }
  }
  return out;
}
