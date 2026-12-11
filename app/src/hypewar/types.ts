/* Hypewar domain types — shared by screens and (later) the API client. */

export type Platform = 'twitch' | 'youtube' | 'instagram' | 'tiktok';
export type MarketKind = 'battle' | 'live_battle' | 'over_under' | 'milestone' | 'go_live' | 'group_leg';
export type MarketStatus = 'upcoming' | 'live' | 'disputing' | 'review' | 'settled' | 'refunded';
export type Side = 'a' | 'b';

export interface Creator {
  handle: string;
  displayName: string;
  platform: Platform;
  verified: boolean; // opted in via bio code
  followers: number;
  color: string; // avatar tint (css color / token)
  image?: string; // profile picture (real Twitch channels)
}

export interface MetricPoint {
  t: number; // unix ms
  a: number;
  b?: number;
}

export interface Trade {
  id: string;
  wallet: string;
  side: Side;
  usdc: number;
  price: number; // 0..1 price paid for the side
  t: number;
}

export interface Market {
  id: string;
  kind: MarketKind;
  title: string;
  question: string; // full rule in one sentence
  platform: Platform;
  metric: string; // human label, e.g. "Peak live viewers"
  metricUnit: string; // e.g. "viewers"
  a: Creator; // YES side
  b?: Creator; // NO side (battles only)
  threshold?: number; // over/under, milestone
  group?: { pda: string; leg: number; logins: string[]; names: string[] }; // "who peaks highest" leg
  liveSince?: number; // go-live: start of the stream seen before the deadline (ms)
  startTs: number;
  endTs: number;
  endReadingAt?: number; // the end reading, when it landed just past the 2-min window and still counted (settlement rule)
  status: MarketStatus;
  priceA: number; // pm-AMM YES price, 0..1
  volume: number; // USDC
  traders: number;
  /** True once the pick counts (volume / traders) came back from the chain stats — so 0 really means "no picks yet". */
  picksKnown?: boolean;
  /** Picks closed early because the result looked decided (Hypewar's estimate ≥ 95%): the house's liquidity was taken
   *  out, so the pool price is meaningless — priceA then shows the live estimate; p = the estimate at closing time. */
  picksClosed?: { at: number; p: number };
  /** The house traded its own pool to Hypewar's estimate (at = last time), so the price isn't just the opening odds. */
  houseRepriced?: { at: number; p: number };
  liquidity: number; // USDC
  series: MetricPoint[];
  trades: Trade[];
  affiliated: boolean; // all creators opted in
  real?: boolean; // backed by live Twitch data + a pm-AMM market (from the API)
  model?: { p: number; lead: number; tLeftSec: number } | null; // time-aware fair odds for side A (API)
  winner?: Side; // settled markets, and markets whose result is in (dispute window)
  payoutAt?: number; // result in: when winning tickets can be cashed (end of the dispute window / on-chain end)
  marketPda?: string;
  /** Taken off the site (My picks only): no page, no names, no line. */
  removed?: boolean;
  /** A creator's battle: their wallet and the mUSDC they backed the pool with (the house has no liquidity in it). */
  creator?: { wallet: string; pool: number; openingP: number | null; suggestedP: number | null };
  evidence?: { label: string; sha256: string; memoSig?: string; t: number; file?: string }[];
}

export interface Position {
  marketId: string;
  side: Side;
  shares: number; // outcome tokens (1 = 1 USDC if it wins)
  cost: number; // USDC spent
}
