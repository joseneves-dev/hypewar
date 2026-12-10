// The decision claim (src/decisionClaim.ts) against a real Postgres: one holder at a time, and a holder that dies
// frees it at once (no 10-minute expiry). Needs TEST_DATABASE_URL.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { claimDecision, type DecisionClaim } from "../src/decisionClaim.ts";
import { skip, testSchema } from "./pgtest.ts";

const { schema, connect } = testSchema("claim");
let admin: pg.Client;

before(async () => {
  if (skip) return;
  admin = await connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.query(`SET search_path = ${schema}`);
  await admin.query("CREATE TABLE markets (id bigint PRIMARY KEY, status text NOT NULL, deciding_at timestamptz)");
  await admin.query("INSERT INTO markets (id, status) VALUES (1, 'open'), (2, 'open'), (3, 'proposed'), (4, 'open'), (5, 'open')");
});
after(async () => {
  if (skip) return;
  await admin.query(`DROP SCHEMA ${schema} CASCADE`);
  await admin.end();
});

const held = (r: Awaited<ReturnType<typeof claimDecision>>): DecisionClaim => {
  assert.equal(typeof r, "object", `expected a claim, got ${String(r)}`);
  return r as DecisionClaim;
};
const decidingAt = async (id: number) => (await admin.query("SELECT deciding_at FROM markets WHERE id = $1", [id])).rows[0].deciding_at;

test("claim: of two connections one holds it; free again once released", { skip }, async () => {
  const a = held(await claimDecision("1", connect));
  assert.ok(await decidingAt(1));
  assert.equal(await claimDecision("1", connect), "busy");
  const other = held(await claimDecision("2", connect)); // another market is independent
  await a.release();
  assert.equal(await decidingAt(1), null);
  const b = held(await claimDecision("1", connect));
  await b.release();
  await other.release();
  await a.release(); // twice is harmless
});

test("claim: a market no longer open is 'closed', and releases the lock", { skip }, async () => {
  assert.equal(await claimDecision("3", connect), "closed");
  const { rows } = await admin.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND objid = 3");
  assert.equal(rows[0].n, 0);
});

test("claim: a holder that decided meanwhile → the next one sees 'closed'", { skip }, async () => {
  const a = held(await claimDecision("4", connect));
  await admin.query("UPDATE markets SET status = 'proposed' WHERE id = 4");
  await a.release();
  assert.equal(await claimDecision("4", connect), "closed");
});

test("claim: a killed holder process frees the claim at once; its stale deciding_at doesn't block", { skip }, async () => {
  const child = spawn(process.execPath, ["--import", "tsx", fileURLToPath(new URL("./fixtures/hold-claim.ts", import.meta.url)), schema, "5"],
    { stdio: ["ignore", "pipe", "inherit"], env: process.env });
  const said = await new Promise<string>((res, rej) => {
    child.stdout.on("data", (d) => res(String(d).trim()));
    child.on("exit", (c) => rej(new Error(`child exited ${c}`)));
  });
  assert.equal(said, "held");
  assert.equal(await claimDecision("5", connect), "busy");
  const stale = await decidingAt(5);
  assert.ok(stale);
  child.kill("SIGKILL");
  await new Promise((r) => child.on("exit", r));
  let got: Awaited<ReturnType<typeof claimDecision>> = "busy";
  for (let i = 0; i < 50 && got === "busy"; i++) { // Postgres notices the closed socket within moments
    got = await claimDecision("5", connect);
    if (got === "busy") await new Promise((r) => setTimeout(r, 100));
  }
  const c = held(got);
  assert.ok(c.at.getTime() >= stale.getTime());
  await c.release();
});

test("claim: lost() once the holder's connection is cut", { skip }, async () => {
  let pid = 0;
  const c = held(await claimDecision("1", async (onError) => {
    const cl = await connect(onError);
    pid = (await cl.query("SELECT pg_backend_pid() AS p")).rows[0].p;
    return cl;
  }));
  assert.equal(c.lost(), false);
  await admin.query("SELECT pg_terminate_backend($1)", [pid]);
  for (let i = 0; i < 50 && !c.lost(); i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(c.lost(), true);
  const next = held(await claimDecision("1", connect)); // and someone else can take it
  await next.release();
  await c.release(); // never throws on a dead connection
});
