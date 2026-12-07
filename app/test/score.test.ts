import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreOf } from '../src/hypewar/format.ts';
import type { Market } from '../src/hypewar/types.ts';

const END = Date.UTC(2026, 11, 12, 12, 31);
const battle = (series: Market['series'], endReadingAt?: number) =>
  ({ metric: 'Peak live viewers', metricUnit: 'viewers', endTs: END, endReadingAt, series } as unknown as Market);

test('score: same window as settlement — the end reading counts when it landed just past the 2 minutes', () => {
  const series = [{ t: END - 60_000, a: 1000, b: 1200 }, { t: END + 130_000, a: 1500, b: 1100 }];
  assert.equal(scoreOf(battle(series), 'a'), 1000); // a reading past the window that isn't the end reading
  assert.equal(scoreOf(battle(series, END + 130_000), 'a'), 1500); // the end reading: counted, as the settlement does
  assert.equal(scoreOf(battle(series, END + 130_000), 'b'), 1200);
});
