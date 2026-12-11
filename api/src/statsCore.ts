// Pure parts of the /stats indexer (no DB, no RPC) — unit-tested.
import { classifyTx } from "./outcome.js";

export interface MarketState { newestSig: string | null; stateHash: string | null; sweptAt: number | null }

/**
 * Which markets need their signatures listed this pass. Every bet, sale, claim, resolve and LP claim writes
 * the market account or its vault, so an unchanged hash of both means no new transaction — no listing needed.
 * Due: never listed, hash changed (or unreadable), or the oldest re-listings (a safety sweep: every market is
 * re-listed at least once per `sweepMs`, `sweepShare` of them per pass, so nothing can be missed for longer).
 */
export function dueMarkets(markets: { pda: string; hash: string | null }[], state: Map<string, MarketState>, nowMs: number, sweepMs = 3_600_000, sweepShare = 1 / 12): { changed: string[]; sweep: string[] } {
  const changed: string[] = [];
  const rest: { pda: string; sweptAt: number }[] = [];
  for (const m of markets) {
    const s = state.get(m.pda);
    if (!s || (!s.newestSig && !s.stateHash) || m.hash === null || s.stateHash !== m.hash) changed.push(m.pda);
    else rest.push({ pda: m.pda, sweptAt: s.sweptAt ?? 0 });
  }
  const stale = rest.filter((m) => nowMs - m.sweptAt >= sweepMs).sort((a, b) => a.sweptAt - b.sweptAt);
  const sweep = stale.slice(0, Math.max(1, Math.ceil(markets.length * sweepShare))).map((m) => m.pda);
  return { changed, sweep };
}

export interface TxRow { market: string; signer: string | null; d: number; dRes: number; blockTime: number }
export interface MarketTotals { trades: number; wallets: Set<string>; volume: number; claims: number; paidOut: number; lpIn: number; lpOut: number }

/** Per-market totals from read transactions: user bets/sales (trades; volume = money bet, so a bet sold back isn't
 *  counted twice), claims, and the LP's (resolver's) flows. */
export function aggregate(txs: TxRow[], tradingEndMs: (market: string) => number, resolver: string,
  creatorOf: (market: string) => string | null | undefined = () => null): Map<string, MarketTotals> {
  const out = new Map<string, MarketTotals>();
  for (const t of txs) {
    let m = out.get(t.market);
    if (!m) out.set(t.market, (m = { trades: 0, wallets: new Set(), volume: 0, claims: 0, paidOut: 0, lpIn: 0, lpOut: 0 }));
    if (t.dRes < -1e-6) m.lpIn += -t.dRes; else if (t.dRes > 1e-6) m.lpOut += t.dRes; // the LP/creator side of every tx
    // A creator's battle: the creator is its LP (opening deposit, pulls, collecting the pool), not a trader.
    if (!t.signer || t.signer === resolver || t.signer === creatorOf(t.market)) continue;
    const kind = classifyTx(t.d, t.blockTime, tradingEndMs(t.market));
    if (kind === "none") continue;
    m.wallets.add(t.signer);
    if (kind === "claim") { m.claims++; m.paidOut += t.d; }
    else { m.trades++; if (kind === "bet") m.volume += -t.d; } // bet, or shares sold back while trading was open
  }
  return out;
}
