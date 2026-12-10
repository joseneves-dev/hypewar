import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BattleSummary } from '../src/hypewar/battleSummary';
import {
  xFitsAt, callFromTicket, callHeadline, callLabel, callPath, callStatus, callUrl, parseCall, pickShareText, winShareText,
} from '../src/hypewar/callShare';

const BETTING = /\b(bet|bets|betting|wager\w*|odds|gambl\w*|stake\w*|payout)\b/i;
const PLATFORM = /twitch|youtube|kick/i;

const base: BattleSummary = {
  id: '42', title: 'Ibai vs AuronPlay', question: '', a: { login: 'ibai', displayName: 'Ibai' }, b: { login: 'auronplay', displayName: 'AuronPlay' },
  peak: true, goLive: false, liveNow: false, scoreA: 52000, scoreB: 61000, unit: 'peak viewers', state: 'live', winner: null,
  startsAt: new Date('2026-12-10T18:00:00Z'), endsAt: new Date('2026-12-10T22:00:00Z'), names: [],
};

test('call: parses side, whole-percent at and one-decimal x', () => {
  assert.deepEqual(parseCall(new URLSearchParams('side=a&at=34&x=2.9')), { side: 'a', at: 34, x: 2.9 });
  assert.deepEqual(parseCall({ side: 'b', at: '40.6', x: '2.44' }), { side: 'b', at: 41, x: 2.4 });
  assert.deepEqual(parseCall({ side: ['a', 'b'], at: ['12'] }), { side: 'a', at: 12 });
});

test('call: clamps at to 1–99 and x to 1–100', () => {
  assert.deepEqual(parseCall({ side: 'a', at: '0', x: '0.2' }), { side: 'a', at: 1 }); // x 1 can't come from 1%
  assert.deepEqual(parseCall({ side: 'a', x: '0.2' }), { side: 'a', x: 1 });
  assert.deepEqual(parseCall({ side: 'a', at: '100', x: '5000' }), { side: 'a', at: 99 }); // x 100 can't come from 99%
  assert.deepEqual(parseCall({ side: 'a', x: '5000' }), { side: 'a', x: 100 });
  assert.deepEqual(parseCall({ side: 'a', at: '0.4' }), { side: 'a', at: 1 });
});

test('call: rejects a bad side, drops junk numbers', () => {
  for (const side of [undefined, '', 'c', 'A', 'a ', 'yes']) assert.equal(parseCall({ side }), null);
  for (const v of ['-5', 'abc', '1e3', 'Infinity', 'NaN', '', '12abc', '0x10']) {
    assert.deepEqual(parseCall({ side: 'b', at: v, x: v }), { side: 'b' }, v);
  }
});

test('call: ticket → call, and the path only carries clean values', () => {
  assert.deepEqual(callFromTicket('a', 10, 29), { side: 'a', at: 34, x: 2.9 });
  assert.deepEqual(callFromTicket('b', 0, 12), { side: 'b' });
  assert.deepEqual(callFromTicket('b', 10, 0), { side: 'b' });
  assert.deepEqual(callFromTicket('a', 10, 5), { side: 'a', at: 99, x: 1 });
  assert.equal(callPath('tw-42', { side: 'a', at: 34, x: 2.9 }), '/battles/tw-42/call?side=a&at=34&x=2.9');
  assert.equal(callPath('tw-42', { side: 'b', x: 10 }), '/battles/tw-42/call?side=b&x=10');
  assert.equal(callPath('tw-42', { side: 'b', at: 250, x: 0.5 }), '/battles/tw-42/call?side=b&at=99&x=1');
  assert.equal(callUrl('tw-7', { side: 'a' }), 'https://www.hypewar.fun/battles/tw-7/call?side=a');
  // Round trip
  const q = new URL(callUrl('tw-7', { side: 'b', at: 41, x: 2.4 })).searchParams;
  assert.deepEqual(parseCall(q), { side: 'b', at: 41, x: 2.4 });
});

test('call: a win only when the battle is settled and that side won', () => {
  assert.equal(callStatus(base, 'a'), 'open');
  assert.equal(callStatus({ ...base, state: 'upcoming' }, 'a'), 'open');
  assert.equal(callStatus({ ...base, state: 'settling' }, 'a'), 'over');
  assert.equal(callStatus({ ...base, state: 'settled', winSide: 'b' }, 'b'), 'won');
  assert.equal(callStatus({ ...base, state: 'settled', winSide: 'b' }, 'a'), 'over');
  assert.equal(callStatus({ ...base, state: 'settled' }, 'a'), 'over');
  assert.equal(callStatus({ ...base, state: 'live', winSide: 'a' }, 'a'), 'open');
});

test('call: headlines', () => {
  const c = { side: 'a' as const, at: 34, x: 2.9 };
  assert.equal(callHeadline('Ibai', c, 'won'), 'Called Ibai at 34% → 2.9x');
  assert.equal(callHeadline('Ibai', { side: 'a', at: 41 }, 'open'), "I'm on Ibai at 41%");
  assert.equal(callHeadline('Ibai', c, 'over'), 'I picked Ibai at 34%');
  assert.equal(callHeadline('Ibai', { side: 'a' }, 'won'), 'Called Ibai');
});

test('call: labels for every battle kind', () => {
  assert.equal(callLabel(base, 'b'), 'AuronPlay');
  assert.equal(callLabel({ ...base, b: null, line: 50000 }, 'a'), 'Ibai over 50,000');
  assert.equal(callLabel({ ...base, b: null, line: 50000 }, 'b'), 'Ibai under 50,000');
  assert.equal(callLabel({ ...base, b: null, goLive: true }, 'b'), 'Ibai staying offline');
  assert.equal(callLabel({ ...base, b: null, groupOf: 3 }, 'a'), 'Ibai for the top peak');
});

test('call: share text names the pick, challenges, and stays free of betting and platform words', () => {
  const c = { side: 'a' as const, at: 34, x: 2.9 };
  const pick = pickShareText('Ibai', c);
  const win = winShareText('Ibai', c);
  assert.match(pick, /^I'm on Ibai at 34% on Hypewar/);
  assert.match(win, /^Called Ibai at 34% → 2\.9x on Hypewar/);
  const kinds = [base, { ...base, b: null, line: 1000 }, { ...base, b: null, goLive: true }, { ...base, b: null, groupOf: 3 }];
  const texts = [pick, win, ...kinds.flatMap((s) => (['a', 'b'] as const).flatMap((side) => (['won', 'open', 'over'] as const).map((st) => callHeadline(callLabel(s, side), c, st))))];
  for (const t of texts) {
    assert.match(t, /Ibai|AuronPlay/);
    assert.doesNotMatch(t, BETTING, t);
    assert.doesNotMatch(t, PLATFORM, t);
  }
  assert.match(pick, /Can you beat me\?/);
  assert.match(pick, /test tokens/);
});

test('call: an x that does not fit at is dropped (an edited link), at is kept', () => {
  assert.deepEqual(parseCall({ side: 'a', at: '60', x: '100' }), { side: 'a', at: 60 });
  assert.deepEqual(parseCall({ side: 'b', at: '10', x: '1' }), { side: 'b', at: 10 });
  assert.deepEqual(parseCall({ side: 'a', at: '1', x: '100' }), { side: 'a', at: 1, x: 100 }); // 1% really pays ~100x
  assert.deepEqual(parseCall({ side: 'a', at: '50', x: '2' }), { side: 'a', at: 50, x: 2 });
  assert.equal(callPath('tw-42', { side: 'a', at: 60, x: 100 }), '/battles/tw-42/call?side=a&at=60');
  assert.equal(xFitsAt(34, 2.9), true);
  assert.equal(xFitsAt(34, 4), false);
  assert.equal(xFitsAt(34, 2), false);
  assert.equal(xFitsAt(99, 1), true);
});

test('call: every real ticket keeps its x', () => {
  for (let spent = 1; spent <= 200; spent += 0.37) {
    for (let back = 0.5; back <= 500; back *= 1.013) {
      const c = callFromTicket('a', spent, back);
      if (c.at !== undefined && c.x !== undefined) assert.ok(xFitsAt(c.at, c.x), `${spent} → ${back}: ${JSON.stringify(c)}`);
    }
  }
});
