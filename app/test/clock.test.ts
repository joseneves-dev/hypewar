import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onClock } from '../src/hypewar/realBattles';
import type { Market } from '../src/hypewar/types';

const m = (status: Market['status']) => ({ status, startTs: 1_000, endTs: 2_000 }) as Market;

test('status follows the clock between fetches: upcoming → live → ended', () => {
  assert.equal(onClock(m('upcoming'), 999).status, 'upcoming');
  assert.equal(onClock(m('upcoming'), 1_000).status, 'live');
  assert.equal(onClock(m('live'), 1_999).status, 'live');
  assert.equal(onClock(m('live'), 2_000).status, 'disputing');
  const same = m('live');
  assert.equal(onClock(same, 1_500), same); // unchanged: the same object (no re-render churn)
});

test('a status the API decided is never changed by the clock', () => {
  for (const s of ['settled', 'review', 'disputing', 'refunded'] as const) assert.equal(onClock(m(s), 500).status, s);
});
