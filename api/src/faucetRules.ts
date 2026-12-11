// Faucet limits (pure: no database or Solana here, so they can be tested). See faucet.ts for how a claim runs.
const LAMPORTS = 1_000_000_000;
export const SOL_DRIP = 0.02 * LAMPORTS; // fees + a few token accounts (rent ~0.002 each); stretches the SOL budget for guest wallets
export const SOL_TOPUP_BELOW = 0.008 * LAMPORTS; // a top-up only when the wallet can't open another battle's accounts
const DAILY_CAP = Number(process.env.FAUCET_DAILY_CAP ?? 200);
// Friends on one Wi-Fi / a demo room share an IP. Failed attempts count too.
export const LIMITS = { perIpPerHour: 5, perIpPerDay: 12, solDripsPerWalletDay: 4, dailyCap: DAILY_CAP };

export type FaucetCounts = { walletMusdcHour: number; walletSolDay: number; ipHour: number; ipDay: number; claimsDay: number };
export type FaucetPlan = { ok: true; musdc: boolean; solBelow: number } | { ok: false; status: number; error: string };

/**
 * What this claim may get, from the last day's claims:
 * - mUSDC once per wallet per hour;
 * - otherwise a SOL-only top-up (a guest wallet runs out of SOL after a few battles: each first pick on a new battle
 *   opens two token accounts), at most solDripsPerWalletDay SOL drips per wallet per day;
 * - per network and overall limits.
 * `solBelow`: SOL is sent only if the wallet holds less than this.
 */
export function planClaim(c: FaucetCounts, hasIp: boolean): FaucetPlan {
  const musdc = c.walletMusdcHour === 0;
  const topUp = !musdc && c.walletSolDay < LIMITS.solDripsPerWalletDay;
  if (!musdc && !topUp) return { ok: false, status: 429, error: "This wallet already claimed in the last hour" };
  if (hasIp && (c.ipHour >= LIMITS.perIpPerHour || c.ipDay >= LIMITS.perIpPerDay)) return { ok: false, status: 429, error: "Too many claims from your network — try again later" };
  if (c.claimsDay >= LIMITS.dailyCap) return { ok: false, status: 429, error: "Faucet daily limit reached — try again tomorrow" };
  return { ok: true, musdc, solBelow: musdc ? SOL_DRIP : SOL_TOPUP_BELOW };
}

// When the pm-AMM faucet is down the house sends its own mUSDC instead: a small amount (the house can't refill from
// anywhere else while that faucet is down, so it has to last for many players), and never below HOUSE_MUSDC_FLOOR
// (0 by default: players first; raise it to keep some for new battles).
const MUSDC = 1_000_000n; // 6 decimals
const units = (name: string, fallback: number) => BigInt(Math.round(Number(process.env[name] ?? fallback) * 1e6));
export const HOUSE_MUSDC = { amount: units("FAUCET_HOUSE_MUSDC", 10), floor: units("HOUSE_MUSDC_FLOOR", 0) };

/** Whether the house may send `amount` and still keep `floor` (all in base units). */
export function houseCanSend(balance: bigint, amount: bigint, floor: bigint): boolean {
  return amount > 0n && balance - amount >= floor;
}

/** Base units → whole mUSDC for replies (amounts here are whole or tenths, so Number is exact enough). */
export const toMusdc = (u: bigint) => Number(u) / Number(MUSDC);
