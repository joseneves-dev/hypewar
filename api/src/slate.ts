// Daily slate: once per UTC day, at SLATE_HOUR_UTC or later, create SLATE_COUNT head-to-head peak-viewer battles
// between live Twitch channels with similar audiences — so the site has fresh battles without someone running
// scripts/create-batch.ts by hand. OFF unless AUTO_SLATE=1.
// Same creation path as POST /battles and create-batch (createBattle: channel checks, minimum followers, opening odds,
// draft-before-send), same liquidity (100 mUSDC per head-to-head) and the same resolver balance floors.
// Once per day across restarts and instances: the day's row in slate_runs is claimed before anything is created (after
// the Twitch and DB reads, so a failed read doesn't use up the day). A run that created nothing (crashed, Helix down,
// no fair pairs, wallet low) leaves the day open and is retried 30+ min later that same day.
import { pool } from "./db.js";
import { createBattle } from "./battles.js";
import { getTopStreams } from "./twitch.js";
import { resolverFunds } from "./funds.js";
import { fundsOk, pairChannels, slateDay } from "./slateCore.js";
import { claimSlateDay, endSlateRun, slateDayState } from "./slateRuns.js";

const env = (name: string, fallback: number) => {
  const v = Number(process.env[name] ?? fallback);
  return Number.isFinite(v) ? v : fallback;
};
const SLATE = {
  hourUtc: Math.min(23, Math.max(0, Math.floor(env("SLATE_HOUR_UTC", 18)))),
  count: Math.min(10, Math.max(1, Math.floor(env("SLATE_COUNT", 3)))),
  minutes: env("SLATE_MINUTES", 1440),
  liquidity: 100,
  minViewers: env("SLATE_MIN_VIEWERS", 1000),
  maxRatio: Math.max(1, env("SLATE_MAX_RATIO", 1.5)),
  language: process.env.SLATE_LANGUAGE || undefined,
};
const CHECK_EVERY_MS = 5 * 60_000;
/** Low funds: try again this much later the same day (someone may top the wallet up). */
const LOW_FUNDS_RETRY_MS = 30 * 60_000;
const GAP_MS = 10_000; // between creations, like create-batch
/** A run that created nothing: look again this much later (its row is taken again once 30 min old, see slateRuns.ts). */
const RETRY_EMPTY_MS = 30 * 60_000;

let doneDay: string | null = null; // this process saw the day's slate done: no DB query until tomorrow
let retryAt = 0;
let slating = false;
let stopping = false;

/** Twitch ids and logins of channels already in an open (or being created) battle or group. */
async function busyChannels(): Promise<Set<string>> {
  const { rows } = await pool.query<{ k: string }>(
    `SELECT DISTINCT lower(k) AS k FROM markets, LATERAL (VALUES (side_a->>'id'), (side_a->>'login'), (side_b->>'id'), (side_b->>'login')) v(k)
     WHERE status IN ('draft', 'open') AND k IS NOT NULL`);
  return new Set(rows.map((r) => r.k));
}

async function runSlate(day: string) {
  // Funds first, before the day is claimed: a wallet that is short now can be topped up and the slate still run today.
  const f = await resolverFunds();
  if (!fundsOk(f, SLATE.liquidity)) {
    retryAt = Date.now() + LOW_FUNDS_RETRY_MS;
    console.warn(`[slate] ${day}: resolver low (mUSDC ${f.usdc}, SOL ${f.sol.toFixed(3)}) — skipped, retrying in ${LOW_FUNDS_RETRY_MS / 60_000} min`);
    return;
  }
  // Then everything that can fail before a battle exists (Helix down, DB blip), still before the claim: a failure
  // here just retries at the next check instead of using up the day.
  const streams = (await getTopStreams(100, SLATE.language)).body.data.map((s) => ({ id: s.user_id, login: s.user_login, viewers: s.viewer_count }));
  const pairs = pairChannels(streams, { minViewers: SLATE.minViewers, maxRatio: SLATE.maxRatio, exclude: await busyChannels() });
  if (!(await claimSlateDay(pool, day))) return; // another instance has it (check() looks again later)
  const created: string[] = [];
  let note = "";
  let uncertain = false;
  try {
    for (const [a, b] of pairs) {
      if (created.length >= SLATE.count || stopping) break;
      if (created.length) await new Promise((r) => setTimeout(r, GAP_MS));
      const funds = await resolverFunds();
      if (!fundsOk(funds, SLATE.liquidity)) { note = `stopped: resolver low (mUSDC ${funds.usdc}, SOL ${funds.sol.toFixed(3)})`; break; }
      try {
        const r = await createBattle({ a: a.login, b: b.login, metric: "peak_viewers", minutes: SLATE.minutes, liquidity: SLATE.liquidity });
        created.push(r.id);
        await pool.query("UPDATE slate_runs SET created_ids = array_append(created_ids, $2::bigint) WHERE day = $1", [day, r.id]);
        console.log(`[slate] ${day}: created #${r.id} ${r.title} (${a.viewers} vs ${b.viewers} viewers)`);
      } catch (e) {
        const msg = (e as Error).message;
        console.warn(`[slate] ${day}: ${a.login} vs ${b.login} not created: ${msg.slice(0, 300)}`);
        // The market may exist on-chain (saved as a draft, the worker settles it): don't pile more sends on top.
        if (/may or may not exist on-chain/.test(msg)) { uncertain = true; note = "stopped after an uncertain create (see logs)"; break; }
      }
    }
    if (!note && created.length < SLATE.count) note = `only ${created.length}/${SLATE.count}: not enough live channels with similar audiences`;
    if (stopping && created.length < SLATE.count) note = `${note ? `${note}; ` : ""}interrupted by shutdown`;
  } catch (e) {
    note = `failed: ${(e as Error).message.slice(0, 200)}`;
    console.warn(`[slate] ${day}: ${note}`);
  } finally {
    // Nothing created (and nothing possibly on-chain): leave the day open, so a later check today tries again.
    const finished = created.length > 0 || uncertain;
    if (finished) doneDay = day;
    else retryAt = Date.now() + RETRY_EMPTY_MS;
    await endSlateRun(pool, day, note || null, finished)
      .catch((e) => console.warn(`[slate] ${day}: could not record the run's end: ${(e as Error).message}`));
  }
  console.log(`[slate] ${day}: ${created.length} battle(s) created${note ? ` — ${note}` : ""}${created.length || uncertain ? "" : " — retrying later today"}`);
}

async function check() {
  const day = slateDay(Date.now(), SLATE.hourUtc);
  if (!day || day === doneDay || Date.now() < retryAt || slating || stopping) return;
  slating = true;
  try {
    const state = await slateDayState(pool, day);
    if (state === "done") { doneDay = day; return; }
    if (state === "wait") return; // a run may be in progress elsewhere; looked at again next check
    await runSlate(day);
  } catch (e) {
    console.warn(`[slate] check failed (retried at the next check): ${(e as Error).message}`);
  } finally {
    slating = false;
  }
}

/** Starts the daily slate if AUTO_SLATE=1 (otherwise does nothing). */
export function startSlate() {
  if (process.env.AUTO_SLATE !== "1") return;
  setInterval(() => void check(), CHECK_EVERY_MS).unref();
  setTimeout(() => void check(), 30_000).unref(); // not right at boot: let the worker's first tick go first
  console.log(`[slate] daily slate on: ${SLATE.count} peak-viewer battles of ${SLATE.minutes} min at ${SLATE.hourUtc}:00 UTC`);
}

/** Shutdown: start no new creation; resolves once a running one is done (it may be sending a transaction). */
export async function stopSlate(maxWaitMs: number) {
  stopping = true;
  const until = Date.now() + maxWaitMs;
  while (slating && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
}
