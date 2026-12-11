// Rules for creator battles (no I/O, so tests can check them directly). See creatorBattles.ts.
import { PublicKey } from "@solana/web3.js";

export const CREATOR_LIMITS = {
  /** mUSDC a creator puts in the pool. The faucet gives 1,000 an hour. */
  minLiquidity: Number(process.env.CREATOR_MIN_LIQUIDITY ?? 25),
  maxLiquidity: Number(process.env.CREATOR_MAX_LIQUIDITY ?? 1000),
  /** Opening odds the creator may pick (basis points of the YES price): 5–95%. */
  minBps: 500,
  maxBps: 9500,
  /** Battle length (minutes): 30 min to 7 days. */
  minMinutes: 30,
  maxMinutes: 7 * 24 * 60,
  /** Open (or being created) battles per wallet. */
  perWallet: Number(process.env.CREATOR_PER_WALLET ?? 3),
  /** Requests per network (IP) per hour, sent or not. */
  perIpHour: Number(process.env.CREATOR_PER_IP_HOUR ?? 5),
  /** Creator battles open at once, all wallets together. */
  openCap: Number(process.env.CREATOR_OPEN_CAP ?? 50),
};

export type CreatorCounts = { walletOpen: number; ipHour: number; allOpen: number };

/** The creator's own choices: their wallet, the opening odds and the pool. Throws a message fit to show them. */
export function validateCreator(o: { creator?: unknown; priceBps?: unknown; liquidity?: unknown; minutes?: unknown }) {
  let wallet: string;
  try {
    const pk = new PublicKey(String(o.creator ?? ""));
    if (!PublicKey.isOnCurve(pk.toBytes())) throw new Error("off-curve");
    wallet = pk.toBase58();
  } catch {
    throw new Error("Connect a wallet first");
  }
  const L = CREATOR_LIMITS;
  const priceBps = Number(o.priceBps);
  if (!Number.isInteger(priceBps) || priceBps < L.minBps || priceBps > L.maxBps) throw new Error(`Opening odds must be ${L.minBps / 100}–${L.maxBps / 100}%`);
  const liquidity = Number(o.liquidity);
  if (!Number.isFinite(liquidity) || liquidity < L.minLiquidity || liquidity > L.maxLiquidity) throw new Error(`Back the pool with ${L.minLiquidity}–${L.maxLiquidity.toLocaleString("en-US")} mUSDC`);
  const minutes = Number(o.minutes ?? 60);
  if (!Number.isFinite(minutes) || minutes < L.minMinutes || minutes > L.maxMinutes) throw new Error("A battle runs from 30 minutes to 7 days");
  return { wallet, priceBps, liquidity: Math.floor(liquidity * 1e6) / 1e6 };
}

/** null when the request may go ahead, else why not (status + message). */
export function checkCreatorLimits(c: CreatorCounts, hasIp: boolean): { status: number; error: string } | null {
  const L = CREATOR_LIMITS;
  if (c.walletOpen >= L.perWallet) return { status: 429, error: `You already have ${L.perWallet} battles running — wait for one to end` };
  if (hasIp && c.ipHour >= L.perIpHour) return { status: 429, error: "Too many battles from your network this hour — try again later" };
  if (c.allOpen >= L.openCap) return { status: 503, error: "Hypewar has as many community battles as it can run right now — try again later" };
  return null;
}

/** A draft's market only counts as Hypewar's if the house is its authority (pm-AMM makes the authority sign
 *  initializeMarket, so only a transaction the house signed can set it) and it holds mUSDC. The market address depends
 *  only on the market id, and /create/open hands that id to the creator: without this check a creator could skip the
 *  house-signed transaction, create the market themselves as its authority, and then settle it however they like. */
export function marketIsHouses(onchain: { authority?: PublicKey; collateralMint?: PublicKey } | null | undefined,
  house: PublicKey, collateralMint: PublicKey) {
  return Boolean(onchain?.authority?.equals?.(house) && onchain.collateralMint?.equals?.(collateralMint));
}
