// One-tap first pick (bet slip): when a remembered pick waits, is placed or is dropped; the step list; and which
// failures may tell the fan their wallet is on Mainnet (never the guest wallet, which is always on devnet).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FUNDING_FAILED, NOT_ENOUGH, PENDING_TIMEOUT_MS, decidePending, pendingMatches, slippageCheck, stepStates, type PendingEnv, type PendingPick } from '../src/hypewar/pendingPick';
import { GENERIC_FAIL, MAINNET_HINT, betErrorMessage, isChunkLoadError } from '../src/hypewar/betErrors';

const pick: PendingPick = { side: 'a', usdc: 5, at: 1_000_000 };
const env = (over: Partial<PendingEnv> = {}): PendingEnv => ({
  open: true, connected: true, guest: true, signer: true, funding: null, balance: null, fundedBefore: false, now: pick.at + 1_000, ...over,
});

test('waits for the wallet, then for the test tokens, then places the pick', () => {
  assert.deepEqual(decidePending(pick, env({ connected: false, signer: false })), { kind: 'wait', step: 'wallet' });
  assert.deepEqual(decidePending(pick, env({ signer: false })), { kind: 'wait', step: 'wallet' });
  assert.deepEqual(decidePending(pick, env({ balance: 0 })), { kind: 'wait', step: 'funds' }); // faucet not started yet
  assert.deepEqual(decidePending(pick, env({ funding: 'start', balance: 0 })), { kind: 'wait', step: 'funds' });
  assert.deepEqual(decidePending(pick, env({ funding: 'done', balance: 0 })), { kind: 'wait', step: 'funds' }); // balance not re-read yet
  assert.deepEqual(decidePending(pick, env({ funding: 'done', balance: null })), { kind: 'wait', step: 'funds' });
  assert.deepEqual(decidePending(pick, env({ funding: 'done', balance: 1000 })), { kind: 'place' });
});

test('an already funded guest wallet places at once', () => {
  assert.deepEqual(decidePending(pick, env({ balance: 250, fundedBefore: true })), { kind: 'place' });
  assert.deepEqual(decidePending(pick, env({ balance: 5 })), { kind: 'place' });
});

test('drops the pick, saying why, when it can never go through', () => {
  assert.deepEqual(decidePending(pick, env({ funding: 'error', balance: 0 })), { kind: 'cancel', reason: FUNDING_FAILED });
  assert.deepEqual(decidePending(pick, env({ balance: 3 })), { kind: 'cancel', reason: NOT_ENOUGH }); // some, not enough: no top-up comes
  assert.deepEqual(decidePending(pick, env({ balance: 0, fundedBefore: true })), { kind: 'cancel', reason: NOT_ENOUGH }); // spent it all
  assert.equal(decidePending(pick, env({ open: false })).kind, 'cancel');
  assert.equal(decidePending(pick, env({ connected: false, now: pick.at + PENDING_TIMEOUT_MS + 1 })).kind, 'cancel');
  assert.equal(decidePending(pick, env({ connected: false, now: pick.at + PENDING_TIMEOUT_MS })).kind, 'wait');
});

test('a wallet app connected instead: dropped quietly (its owner confirms picks in the app)', () => {
  assert.deepEqual(decidePending(pick, env({ guest: false, balance: 1000 })), { kind: 'cancel', reason: null });
});

test('steps: the ones before the current step are done, the rest to come', () => {
  assert.deepEqual(stepStates('wallet').map((s) => s.state), ['current', 'todo', 'todo']);
  assert.deepEqual(stepStates('funds').map((s) => s.state), ['done', 'current', 'todo']);
  assert.deepEqual(stepStates('placing').map((s) => s.state), ['done', 'done', 'current']);
  assert.deepEqual(stepStates('wallet').map((s) => s.label), ['Setting up your wallet', 'Getting test tokens', 'Placing your pick']);
});

test('the "probably on Mainnet" hint is for wallet apps only', () => {
  for (const msg of ['AccountNotFound', 'Simulation failed: could not find account', 'unknown error', 'Transaction reverted during simulation']) {
    assert.equal(betErrorMessage(msg), MAINNET_HINT);
    assert.equal(betErrorMessage(msg, true), GENERIC_FAIL);
  }
});

test('other failures read the same for every wallet', () => {
  for (const guest of [false, true]) {
    assert.equal(betErrorMessage('custom program error: 0x1776', guest), 'Not enough mUSDC in your wallet — use “Get test funds”.');
    assert.equal(betErrorMessage('User rejected the request', guest), 'Transaction cancelled in your wallet.');
    assert.match(betErrorMessage('insufficient lamports 10, need 2039280', guest), /out of SOL/);
    assert.match(betErrorMessage('429 Too Many Requests', guest), /devnet is busy/);
  }
});

test('a pending pick is placed only while the slip still shows it', () => {
  assert.equal(pendingMatches(pick, 'a', 5), true);
  assert.equal(pendingMatches(pick, 'b', 5), false); // the side flipped (e.g. to the favourite) after the tap
  assert.equal(pendingMatches(pick, 'a', 10), false);
});

test('slippage is measured from the shares shown at the tap', () => {
  // Shown 10 shares at the tap; the price has since moved: 9.8 is within 3%, 9.6 is not (ask again).
  assert.deepEqual(slippageCheck(10e6, { sharesRaw: 9.8e6, minOut: 9.7e6 }), { kind: 'ok', minOut: 9.7e6 });
  assert.deepEqual(slippageCheck(10e6, { sharesRaw: 9.6e6, minOut: 9.5e6 }), { kind: 'moved' });
  // Better than shown: never sign for less than 3% under what the fan saw, nor more than the pool gives.
  assert.deepEqual(slippageCheck(10e6, { sharesRaw: 11e6, minOut: 9e6 }), { kind: 'ok', minOut: 9.7e6 });
  assert.deepEqual(slippageCheck(10e6, { sharesRaw: 9.75e6, minOut: 9e6 }), { kind: 'ok', minOut: 9.7e6 });
  // Nothing shown: the quote's own minimum.
  assert.deepEqual(slippageCheck(0, { sharesRaw: 9e6, minOut: 8.9e6 }), { kind: 'ok', minOut: 8.9e6 });
});

test('a failed SDK chunk download is told apart from a failed pick', () => {
  const ce = new Error('Loading chunk 812 failed.\n(error: https://hypewar.fun/_next/static/chunks/812.js)'); ce.name = 'ChunkLoadError';
  assert.equal(isChunkLoadError(ce), true);
  assert.equal(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/y.js')), true);
  assert.equal(isChunkLoadError(new Error('custom program error: 0x1770')), false);
  assert.equal(isChunkLoadError(null), false);
});
