import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estShares, multiplier } from '../src/hypewar/format';

test('shown odds include the 2% fee: a 50/50 side reads 1.96x, not 2.00x', () => {
  assert.equal(multiplier(0.5).toFixed(2), '1.96');
  assert.equal(multiplier(0.25).toFixed(2), '3.92');
  assert.equal(multiplier(0), 0);
});

test('the odds on the cards match what a small pick pays', () => {
  for (const p of [0.1, 0.37, 0.5, 0.82]) {
    const stake = 10;
    assert.ok(Math.abs(estShares(stake, p) / stake - multiplier(p)) < 1e-9, String(p));
  }
});
