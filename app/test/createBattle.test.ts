import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiBody, clampPct } from '../src/hypewar/createBattle';
import { collectPool, isNothingToClaim } from '../src/hypewar/creatorCollect';

test('create form → API body: b for a battle, line for an over/under, neither for go-live', () => {
  assert.deepEqual(apiBody({ kind: 'battle', metric: 'peak_viewers', a: ' @Ibai ', b: 'AuronPlay', line: '5', minutes: 180 }),
    { a: 'ibai', b: 'auronplay', metric: 'peak_viewers', minutes: 180 });
  assert.deepEqual(apiBody({ kind: 'over_under', metric: 'follower_gain', a: 'ibai', b: 'x', line: '20000', minutes: 60 }),
    { a: 'ibai', line: 20000, metric: 'follower_gain', minutes: 60 });
  assert.deepEqual(apiBody({ kind: 'go_live', metric: 'goes_live', a: 'ibai', b: 'x', line: '9', minutes: 1440 }),
    { a: 'ibai', metric: 'goes_live', minutes: 1440 });
});

test('opening odds stay within 5–95%', () => {
  assert.equal(clampPct(2), 5);
  assert.equal(clampPct(99), 95);
  assert.equal(clampPct(62.4), 62);
});

test('collecting a pool: a step with nothing left is fine, a real failure is not', async () => {
  assert.ok(isNothingToClaim('custom program error: 0x177b')); // 6011
  assert.ok(!isNothingToClaim('User rejected the request'));
  assert.equal(await collectPool([async () => 'sig', async () => { throw new Error('Error Number: 6006'); }]), 1);
  await assert.rejects(collectPool([async () => { throw new Error('User rejected the request'); }]), /rejected/);
});
