// The wallet panel's message after "Get test funds".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fundsMessage } from '../src/hypewar/faucet';

test('says how much mUSDC came, from either source', () => {
  assert.equal(fundsMessage({ musdc: true, amount: 1000, sol: true, notes: [] }), 'Sent 1,000 mUSDC + 0.02 SOL for fees');
  assert.equal(fundsMessage({ musdc: true, amount: 100, sol: false, notes: ['Wallet already has enough SOL for fees'] }), 'Sent 100 mUSDC');
});

test('SOL arrived but no mUSDC: says the mUSDC part failed', () => {
  assert.equal(fundsMessage({ musdc: false, sol: true, notes: ['mUSDC faucet unavailable right now'] }), 'Sent 0.02 SOL for fees. mUSDC faucet unavailable right now');
});

test('sent but not confirmed yet: says it is on its way', () => {
  assert.equal(
    fundsMessage({ musdc: true, amount: 10, sol: true, notes: ['Your mUSDC is on its way — it can take a minute to show'] }),
    'Sent 10 mUSDC + 0.02 SOL for fees. Your mUSDC is on its way — it can take a minute to show');
});
