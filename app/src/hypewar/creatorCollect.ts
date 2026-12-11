/* A creator collecting their pool after settlement: claimLpResiduals (their share of the pool, as outcome tokens) then
 * claimWinnings (the winning side for mUSDC). A step the program refuses because there is nothing left is not an
 * error: the money was already collected. Same rule as the API's isNothingToClaim (api/src/outcome.ts). */
const NOTHING_CODES = new Set([6006, 6011]);
export function isNothingToClaim(msg: string): boolean {
  if (/AccountNotInitialized|could not find|\b(InsufficientBalance|NoResidualsToClaim)\b/.test(msg)) return true;
  const hex = msg.match(/custom program error: 0x([0-9a-f]+)/i);
  const num = msg.match(/Error Number: (\d+)/);
  const code = hex ? parseInt(hex[1], 16) : num ? Number(num[1]) : NaN;
  return NOTHING_CODES.has(code);
}

const KEY = (wallet: string, market: string) => `hypewar:collected:${wallet}:${market}`;
export const wasCollected = (wallet: string, market: string) => {
  try { return Boolean(localStorage.getItem(KEY(wallet, market))); } catch { return false; }
};
export const markCollected = (wallet: string, market: string) => {
  try { localStorage.setItem(KEY(wallet, market), '1'); } catch { /* storage unavailable */ }
};

/** Run both steps; returns how many actually sent something. Throws on a real failure (wallet refusal, RPC). */
export async function collectPool(steps: (() => Promise<string>)[]): Promise<number> {
  let sent = 0;
  for (const step of steps) {
    try { await step(); sent++; } catch (e) {
      if (!isNothingToClaim(String((e as Error).message ?? e))) throw e;
    }
  }
  return sent;
}
