/* A failed pick's error → plain words for the bet slip. */

/** The wallet can't pay Solana's fees or the rent of the battle's token accounts (each first pick on a new battle opens
 *  two, ~0.004 SOL): a guest wallet runs out after a few battles. "0x1" alone is the token program's "not enough mUSDC". */
export const SOL_SHORT = /insufficient lamports|no record of a prior credit|insufficient funds for (fee|rent)|InsufficientFundsFor(Fee|Rent)/i;

/** pm-AMM program errors (IDL codes 6000+, also seen as hex 0x1770+) → plain words. */
const PROGRAM_ERRORS: Record<number, string> = {
  6000: 'This battle has already been settled — picks are closed.',
  6002: 'Picks have closed for this battle.',
  6004: 'The pool can’t fill a pick that size right now — try a smaller amount.',
  6005: 'Price moved — try again.',
  6006: 'Not enough mUSDC in your wallet — use “Get test funds”.',
  6007: 'Price moved — try again.',
  6013: 'That amount isn’t valid — try a different stake.',
  6015: 'The pool can’t fill a pick that size right now — try a smaller amount.',
};

export const MAINNET_HINT = 'Your wallet is probably on Solana Mainnet. Switch it to Solana Devnet (Phantom / Solflare: Settings → Developer / Testnet mode) and try again. MetaMask has no Solana Devnet yet — use Phantom or Solflare.';
/** The pm-AMM SDK chunk didn't download (offline, flaky network, or a new deploy replaced it). */
export const SDK_LOAD_FAILED = 'Couldn’t load the Solana tools for this page — check your connection and tap again. If it keeps failing, reload the page.';

/** A dynamic import (code chunk) that failed to load, as webpack / browsers report it. */
export function isChunkLoadError(err: unknown): boolean {
  const e = err as { name?: string; message?: string } | null;
  if (!e) return false;
  return e.name === 'ChunkLoadError' || /Loading chunk [\w-]+ failed|Loading CSS chunk|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i.test(e.message ?? '');
}

export const GENERIC_FAIL = 'The pick didn’t go through — try again in a moment.';

/** `guest`: the in-browser guest wallet, which is always on devnet — never tell its owner to switch networks. */
export function betErrorMessage(msg: string, guest = false): string {
  if (/reject|denied|cancel/i.test(msg)) return 'Transaction cancelled in your wallet.';
  const hex = msg.match(/custom program error: 0x([0-9a-f]+)/i)?.[1];
  const dec = msg.match(/Error Number: (\d+)|"Custom":\s*(\d+)/);
  const n = hex ? parseInt(hex, 16) : dec ? Number(dec[1] ?? dec[2]) : NaN;
  if (Number.isFinite(n) && n >= 6000) return PROGRAM_ERRORS[n] ?? `The market rejected the pick (program error ${n}) — try again.`;
  if (/InsufficientOutput|Slippage/i.test(msg)) return 'Price moved — try again.';
  if (/MarketExpired|AlreadyResolved/i.test(msg)) return 'Picks have closed for this battle.';
  if (SOL_SHORT.test(msg)) return 'Your wallet is out of SOL for network fees — tap “Get SOL for fees” below (free test SOL).';
  if (/insufficient funds|custom program error: 0x1\b/i.test(msg)) return 'Not enough mUSDC — use “Get test funds”.';
  if (/blockhash not found|429|too many requests|fetch failed|network/i.test(msg)) return 'Solana devnet is busy — try again in a moment.';
  // Accounts that don't exist / MetaMask's generic simulation failure: almost always a wallet app on Mainnet.
  if (!guest && /AccountNotFound|could not find account|unknown error|reverted during simulation/i.test(msg)) return MAINNET_HINT;
  console.warn('[hypewar] bet failed:', msg); // the details, for whoever opens the console
  return GENERIC_FAIL;
}
