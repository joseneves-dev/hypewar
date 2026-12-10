/*
 * One-tap first pick. A visitor with no wallet taps "Play now" on a real battle: the slip remembers the pick (side +
 * stake), the guest wallet is created and funded (usePlayNow / GuestAutoFund), and the pick is placed by itself once
 * the wallet can pay for it. decidePending() is the rule the slip runs on every change of wallet, funding or balance.
 */
import type { Side } from './types';

/** `shownRaw`: the shares (raw, 6 decimals) the slip showed when the fan tapped — the price they agreed to. */
export interface PendingPick { side: Side; usdc: number; at: number; shownRaw?: number }
/** What the slip knows right now. `funding` is GuestAutoFund's last state ('start' | 'done' | 'error' | null). */
export interface PendingEnv {
  open: boolean; connected: boolean; guest: boolean; signer: boolean;
  funding: string | null; balance: number | null; fundedBefore: boolean; now: number;
}
export type PendingStep = 'wallet' | 'funds' | 'placing';
export type PendingDecision =
  | { kind: 'wait'; step: Exclude<PendingStep, 'placing'> }
  | { kind: 'place' }
  /** reason null: drop it quietly (a wallet app was connected instead: its owner confirms picks there). */
  | { kind: 'cancel'; reason: string | null };

/** Wallet + faucet (which retries for up to ~45 s when busy) + its confirmation, with room to spare. */
export const PENDING_TIMEOUT_MS = 90_000;

export const FUNDING_FAILED = 'Couldn’t send test money automatically — tap “Get test funds” below.';
export const NOT_ENOUGH = 'Not enough mUSDC — tap “Get test funds” below.';

export function decidePending(p: PendingPick, e: PendingEnv): PendingDecision {
  if (!e.open) return { kind: 'cancel', reason: 'Picks have closed for this battle.' };
  if (e.now - p.at > PENDING_TIMEOUT_MS) return { kind: 'cancel', reason: 'Setting up your wallet took too long — tap the button to try again.' };
  if (!e.connected || !e.signer) return { kind: 'wait', step: 'wallet' };
  if (!e.guest) return { kind: 'cancel', reason: null };
  if (e.funding === 'start') return { kind: 'wait', step: 'funds' };
  if (e.funding === 'error') return { kind: 'cancel', reason: FUNDING_FAILED };
  if (e.balance === null) return { kind: 'wait', step: 'funds' };
  if (e.balance >= p.usdc) return { kind: 'place' };
  // Some money but not enough: no automatic top-up is coming (GuestAutoFund only funds an empty wallet).
  if (e.balance >= 1) return { kind: 'cancel', reason: NOT_ENOUGH };
  // Empty and funded before (spent it all): nothing more is coming either. Otherwise the test funds are on their way
  // (or just landed and the balance hasn't been re-read yet).
  if (e.fundedBefore && e.funding === null) return { kind: 'cancel', reason: NOT_ENOUGH };
  return { kind: 'wait', step: 'funds' };
}

/** Does the slip still show the remembered pick? Placing it is only right when side and stake are what the fan tapped. */
export function pendingMatches(p: PendingPick, side: Side, usdc: number): boolean {
  return p.side === side && p.usdc === usdc;
}

/** How far the price may move against the fan between what they saw and what they get, before asking again. */
export const SLIPPAGE = 0.03;

/**
 * The fresh quote against the shares the fan agreed to (`shownRaw`, 0 when nothing was shown): 'moved' when it is more
 * than 3% worse (show the new payout and ask for a second tap), else the minimum shares to sign for — never more than
 * 3% below what they saw, never above what the pool gives now.
 */
export function slippageCheck(shownRaw: number, q: { sharesRaw: number; minOut: number }): { kind: 'moved' } | { kind: 'ok'; minOut: number } {
  if (!(shownRaw > 0)) return { kind: 'ok', minOut: q.minOut };
  if (q.sharesRaw < shownRaw * (1 - SLIPPAGE)) return { kind: 'moved' };
  return { kind: 'ok', minOut: Math.min(q.sharesRaw, Math.max(q.minOut, Math.floor(shownRaw * (1 - SLIPPAGE)))) };
}

export const PENDING_STEPS: { id: PendingStep; label: string }[] = [
  { id: 'wallet', label: 'Setting up your wallet' },
  { id: 'funds', label: 'Getting test tokens' },
  { id: 'placing', label: 'Placing your pick' },
];

/** Each step's state for the progress list: done, current or still to come. */
export function stepStates(current: PendingStep): { id: PendingStep; label: string; state: 'done' | 'current' | 'todo' }[] {
  const i = PENDING_STEPS.findIndex((s) => s.id === current);
  return PENDING_STEPS.map((s, j) => ({ ...s, state: j < i ? 'done' : j === i ? 'current' : 'todo' }));
}
