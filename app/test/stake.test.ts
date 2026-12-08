// Stake box: what the visitor types becomes the stake sent on-chain, so "2,5" on a European phone keypad must be 2.5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanStake } from '../src/hypewar/format';

test('a comma is a decimal point (European keypads), not a typo to drop', () => {
  assert.equal(cleanStake('2,5'), '2.5');
  assert.equal(cleanStake('10,75'), '10.75');
  assert.equal(cleanStake('0,5'), '0.5');
});

test('one decimal point, two decimals at most, no letters, capped at 10,000', () => {
  assert.equal(cleanStake('2.5.5'), '2.55');
  assert.equal(cleanStake('3.14159'), '3.14');
  assert.equal(cleanStake('12abc'), '12');
  assert.equal(cleanStake('25000'), '10000');
  assert.equal(cleanStake(''), '');
});
