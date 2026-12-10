// The home page's server-rendered battle list: which battles go in the HTML, and the same markets on the server and in
// the browser's first render (pinned clock, UTC times) so hydration matches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeBattles } from '../src/hypewar/battleSummary';
import { initialBattles, toMarket, type ApiBattle } from '../src/hypewar/realBattles';
import { dayTime } from '../src/hypewar/format';

const row = (id: number, status: string, over: Partial<ApiBattle> = {}): ApiBattle => ({
  id: String(id), market_pda: `pda${id}`, title: `Battle ${id}`, metric: 'peak_viewers', kind: 'live_battle', rule: null,
  side_a: { login: 'ibai', id: '1', displayName: 'Ibai', image: '' }, side_b: { login: 'auron', id: '2', displayName: 'AuronPlay', image: '' },
  start_ts: '2026-12-10T18:00:00Z', end_ts: '2026-12-10T22:30:00Z', status, outcome: null, dispute_until: null,
  end_memo_sig: null, resolve_sig: null, override_reason: null, ...over,
});

test('homeBattles: open battles first, then the newest finished ones, capped, in the API order', () => {
  const list = [row(9, 'resolved'), row(8, 'active'), row(7, 'resolved'), row(6, 'proposed'), row(5, 'resolved')];
  assert.deepEqual(homeBattles(list, 3).map((b) => b.id), ['9', '8', '6']);
  assert.deepEqual(homeBattles(list, 10).map((b) => b.id), ['9', '8', '7', '6', '5']);
  // More open battles than room: the newest open ones, no finished ones.
  assert.deepEqual(homeBattles([row(3, 'active'), row(2, 'resolved'), row(1, 'active')], 1).map((b) => b.id), ['3']);
});

test('homeBattles: no list (API down) is an empty list, not an error', () => {
  assert.deepEqual(homeBattles(null), []);
  assert.deepEqual(homeBattles([]), []);
});

test('dayTime: UTC with a marker for the server render, else the local zone', () => {
  const ts = Date.UTC(2026, 11, 10, 22, 30);
  assert.equal(dayTime(ts, true), '10 Dec, 22:30 UTC');
  assert.equal(dayTime(ts), new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
});

test('toMarket with a pinned clock: status and question depend only on the row and that clock', () => {
  const b = row(42, 'active');
  const before = toMarket(b, { now: Date.parse('2026-12-10T17:00:00Z'), utc: true });
  const during = toMarket(b, { now: Date.parse('2026-12-10T20:00:00Z'), utc: true });
  const after = toMarket(b, { now: Date.parse('2026-12-10T23:00:00Z'), utc: true });
  assert.equal(before.status, 'upcoming');
  assert.equal(during.status, 'live');
  assert.equal(after.status, 'disputing');
  assert.equal(during.question, 'Who hits the higher peak live viewers on Twitch before 10 Dec, 22:30 UTC?');
  assert.deepEqual(toMarket(b, { now: Date.parse('2026-12-10T20:00:00Z'), utc: true }), during); // same input, same market
});

test('initialBattles: server rows become a loaded list; none (API down) stays "loading"', () => {
  const at = Date.parse('2026-12-10T20:00:00Z');
  const list = initialBattles({ rows: [row(1, 'active'), row(2, 'resolved', { outcome: 'yes' })], at });
  assert.equal(list.loaded, true);
  assert.deepEqual(list.map((m) => [m.id, m.status]), [['tw-1', 'live'], ['tw-2', 'settled']]);
  assert.equal(list[1].winner, 'a');
  for (const empty of [null, undefined, { rows: [], at }]) {
    const l = initialBattles(empty);
    assert.equal(l.length, 0);
    assert.equal(l.loaded, undefined);
  }
});
