// /health warnings: reported in the body, never a reason for a non-200 (Railway would restart the service).
import { test } from "node:test";
import assert from "node:assert/strict";
import { healthWarnings } from "../src/healthCore.ts";

test("health: all fine → no warnings", () => {
  assert.deepEqual(healthWarnings({ resolverSol: 5, overdue: { proposed: 0, review: 0 } }), []);
});

test("health: low SOL warns, at the floor does not", () => {
  assert.equal(healthWarnings({ resolverSol: 0.4, overdue: { proposed: 0, review: 0 } }).length, 1);
  assert.match(healthWarnings({ resolverSol: 0.4, overdue: { proposed: 0, review: 0 } })[0], /SOL low: 0\.400/);
  assert.deepEqual(healthWarnings({ resolverSol: 1, overdue: { proposed: 0, review: 0 } }), []);
  assert.equal(healthWarnings({ resolverSol: 1.5, overdue: { proposed: 0, review: 0 }, solWarnBelow: 2 }).length, 1);
});

test("health: RPC error is a warning with the generic message, not the RPC detail", () => {
  const w = healthWarnings({ resolverSol: null, resolverSolError: "could not read the resolver balance (RPC error)", overdue: { proposed: 0, review: 0 } });
  assert.deepEqual(w, ["could not read the resolver balance (RPC error)"]);
  assert.equal(healthWarnings({ resolverSol: null, overdue: { proposed: 0, review: 0 } }).length, 1);
});

test("health: overdue proposed and review battles each warn; unknown count warns", () => {
  const w = healthWarnings({ resolverSol: 5, overdue: { proposed: 2, review: 1 } });
  assert.equal(w.length, 2);
  assert.match(w[0], /^2 battle\(s\) proposed/);
  assert.match(w[1], /^1 battle\(s\) in review/);
  assert.deepEqual(healthWarnings({ resolverSol: 5, overdue: null }), ["could not count overdue battles"]);
});

test("health: a timed-out overdue count reports its own warning", () => {
  const w = healthWarnings({ resolverSol: 5, overdue: null, overdueError: "could not count overdue battles (timed out after 2 s)" });
  assert.deepEqual(w, ["could not count overdue battles (timed out after 2 s)"]);
});
