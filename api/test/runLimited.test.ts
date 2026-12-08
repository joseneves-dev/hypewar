// End readings of many battles ending together run side by side, a few at a time: never more than the limit at once,
// every one runs, and one failing doesn't stop the others.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runLimited } from "../src/runLimited.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("15 jobs, 5 at a time: all run, never more than 5 at once, much faster than one after another", async () => {
  let active = 0;
  let peak = 0;
  const done: number[] = [];
  const jobs = Array.from({ length: 15 }, (_, i) => async () => {
    active++; peak = Math.max(peak, active);
    await wait(20);
    active--; done.push(i);
  });
  const t = Date.now();
  await runLimited(jobs, 5, () => assert.fail("no job fails"));
  assert.equal(done.length, 15);
  assert.equal(peak, 5);
  assert.ok(Date.now() - t < 15 * 20, "side by side, not one after another");
});

test("a failing job is reported and the others still run", async () => {
  const ran: number[] = [];
  const failed: number[] = [];
  const jobs = [0, 1, 2, 3].map((i) => async () => { if (i === 1) throw new Error("twitch down"); ran.push(i); });
  await runLimited(jobs, 2, (e, i) => { failed.push(i); assert.match((e as Error).message, /twitch down/); });
  assert.deepEqual(ran.sort(), [0, 2, 3]);
  assert.deepEqual(failed, [1]);
});

test("no jobs: returns at once", async () => {
  await runLimited([], 5, () => assert.fail());
});
