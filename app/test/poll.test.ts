// Browser polling: hidden tabs make no requests, a visible tab catches up at once, and a value shown by
// several components (the wallet balance in the header and in the bet slip) is read once per tick.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startPoll, subscribeShared, type VisibilityDoc } from '../src/hypewar/poll';

function fakeDoc(state = 'visible') {
  const fs = new Set<() => void>();
  const doc: VisibilityDoc & { set(s: string): void; listeners: number } = {
    visibilityState: state,
    addEventListener: (_t, f) => { fs.add(f); },
    removeEventListener: (_t, f) => { fs.delete(f); },
    set(s) { this.visibilityState = s; fs.forEach((f) => f()); },
    get listeners() { return fs.size; },
  };
  return doc;
}
const flush = () => new Promise<void>((r) => setImmediate(r));

test('polls while visible, stops while hidden, catches up at once when visible again', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const doc = fakeDoc();
  let n = 0;
  const stop = startPoll(() => { n++; }, 10_000, doc);
  assert.equal(n, 1); // first load at once
  t.mock.timers.tick(30_000);
  assert.equal(n, 4);
  doc.set('hidden');
  t.mock.timers.tick(120_000);
  assert.equal(n, 4); // nothing from a background tab
  doc.set('visible');
  assert.equal(n, 5); // stale → read at once
  t.mock.timers.tick(10_000);
  assert.equal(n, 6);
  stop();
  t.mock.timers.tick(60_000);
  assert.equal(n, 6);
  assert.equal(doc.listeners, 0);
});

test('switching tabs back and forth quickly does not fire a read each time', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const doc = fakeDoc();
  let n = 0;
  startPoll(() => { n++; }, 15_000, doc);
  for (let i = 0; i < 5; i++) { doc.set('hidden'); t.mock.timers.tick(500); doc.set('visible'); }
  assert.equal(n, 1);
});

test('ms = null reads once and never again; stop() from inside (settled battle) ends polling', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const doc = fakeDoc();
  let n = 0;
  startPoll(() => { n++; }, null, doc);
  doc.set('hidden'); doc.set('visible');
  t.mock.timers.tick(3_600_000);
  assert.equal(n, 1);
  assert.equal(doc.listeners, 0);

  let m = 0;
  startPoll((stop) => { if (++m === 3) stop(); }, 10_000, doc);
  t.mock.timers.tick(100_000);
  assert.equal(m, 3);
  assert.equal(doc.listeners, 0);
});

test('a page opened in a background tab loads once, then waits until it is shown', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const doc = fakeDoc('hidden');
  let n = 0;
  startPoll(() => { n++; }, 10_000, doc);
  t.mock.timers.tick(60_000);
  assert.equal(n, 1);
  doc.set('visible');
  assert.equal(n, 2);
});

test('shared: three components showing the balance → one read per tick; last value given to late subscribers', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const doc = fakeDoc();
  const target = new EventTarget();
  let reads = 0;
  const read = async () => ++reads * 10;
  const seen: number[][] = [[], [], []];
  const offs = seen.map((s) => subscribeShared('bal|w1', read, 30_000, (v: number) => s.push(v), { event: 'hw:balance', target, doc }));
  await flush();
  assert.equal(reads, 1);
  t.mock.timers.tick(30_000);
  await flush();
  assert.equal(reads, 2);
  assert.deepEqual(seen.map((s) => s.at(-1)), [20, 20, 20]);
  const late: number[] = [];
  const offLate = subscribeShared('bal|w1', read, 30_000, (v: number) => late.push(v), { event: 'hw:balance', target, doc });
  assert.deepEqual(late, [20]); // at once, no extra read
  assert.equal(reads, 2);
  offs.forEach((f) => f()); offLate();
  t.mock.timers.tick(300_000);
  target.dispatchEvent(new Event('hw:balance'));
  await flush();
  assert.equal(reads, 2); // nobody subscribed: no polling, no event reads
});

test('shared: a refresh event during a read runs another read after it (the balance after a bet is not lost)', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const doc = fakeDoc();
  const target = new EventTarget();
  let reads = 0;
  let release: (() => void) | undefined;
  const read = () => { reads++; return new Promise<number>((r) => { release = () => r(reads); }); };
  const got: number[] = [];
  const off = subscribeShared('bal|w2', read, 30_000, (v: number) => got.push(v), { event: 'hw:balance', target, doc });
  target.dispatchEvent(new Event('hw:balance')); // bet confirmed while the first read is in flight
  target.dispatchEvent(new Event('hw:balance'));
  assert.equal(reads, 1);
  release!(); await flush();
  assert.equal(reads, 2); // exactly one follow-up read
  release!(); await flush();
  assert.deepEqual(got, [1, 2]);
  off();
});

test('shared: a failed read (undefined) keeps the last value', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const doc = fakeDoc();
  const vals: (number | undefined)[] = [5, undefined];
  const got: number[] = [];
  const off = subscribeShared('bal|w3', async () => vals.shift(), 30_000, (v: number) => got.push(v), { doc, target: null });
  await flush();
  t.mock.timers.tick(30_000); await flush();
  assert.deepEqual(got, [5]);
  off();
});


test('shared: a read that never answers is given up after 15 s, so later reads still happen', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: 1_000_000 });
  const doc = fakeDoc();
  let reads = 0;
  const got: number[] = [];
  const read = () => { reads++; return reads === 1 ? new Promise<number>(() => {}) : Promise.resolve(42); }; // first one hangs
  const off = subscribeShared('bal|w4', read, 30_000, (v: number) => got.push(v), { doc, target: null });
  t.mock.timers.tick(15_000); await flush();
  t.mock.timers.tick(15_000); await flush(); // next poll tick
  assert.equal(reads, 2);
  assert.deepEqual(got, [42]);
  off();
});
