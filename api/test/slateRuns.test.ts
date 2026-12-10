// The daily slate's day claim (src/slateRuns.ts) against a real Postgres. Needs TEST_DATABASE_URL.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import { claimSlateDay, endSlateRun, slateDayState } from "../src/slateRuns.ts";
import { skip, testSchema } from "./pgtest.ts";

const { schema, connect } = testSchema("slate");
let db: pg.Client;

before(async () => {
  if (skip) return;
  db = await connect();
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`SET search_path = ${schema}`);
  await db.query(`CREATE TABLE slate_runs (day date PRIMARY KEY, started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz, created_ids bigint[] NOT NULL DEFAULT '{}', note text)`);
});
after(async () => {
  if (skip) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.end();
});
const age = (day: string, min: number) => db.query(`UPDATE slate_runs SET started_at = now() - $2::interval WHERE day = $1`, [day, `${min} minutes`]);

test("slate day: free → claimed once; a fresh unfinished run is 'wait'", { skip }, async () => {
  assert.equal(await slateDayState(db, "2026-12-01"), "free");
  assert.equal(await claimSlateDay(db, "2026-12-01"), true);
  assert.equal(await claimSlateDay(db, "2026-12-01"), false);
  assert.equal(await slateDayState(db, "2026-12-01"), "wait");
});

test("slate day: a run that died before creating anything is taken again after 30 min, by one claimant", { skip }, async () => {
  await claimSlateDay(db, "2026-12-02");
  await age("2026-12-02", 29);
  assert.equal(await claimSlateDay(db, "2026-12-02"), false);
  await age("2026-12-02", 31);
  assert.equal(await slateDayState(db, "2026-12-02"), "free");
  const both = await Promise.all([claimSlateDay(db, "2026-12-02"), claimSlateDay(db, "2026-12-02")]);
  assert.deepEqual(both.sort(), [false, true]);
  assert.equal(await slateDayState(db, "2026-12-02"), "wait"); // started_at was reset
});

test("slate day: a run that created nothing and ended unfinished is retried; finished or with battles is done", { skip }, async () => {
  await claimSlateDay(db, "2026-12-03");
  await endSlateRun(db, "2026-12-03", "only 0/3", false);
  await age("2026-12-03", 31);
  assert.equal(await claimSlateDay(db, "2026-12-03"), true);
  await endSlateRun(db, "2026-12-03", null, true);
  await age("2026-12-03", 31);
  assert.equal(await slateDayState(db, "2026-12-03"), "done");
  assert.equal(await claimSlateDay(db, "2026-12-03"), false);

  await claimSlateDay(db, "2026-12-04"); // crashed after creating one battle: never again
  await db.query("UPDATE slate_runs SET created_ids = '{42}' WHERE day = '2026-12-04'");
  await age("2026-12-04", 120);
  assert.equal(await slateDayState(db, "2026-12-04"), "done");
  assert.equal(await claimSlateDay(db, "2026-12-04"), false);
});
