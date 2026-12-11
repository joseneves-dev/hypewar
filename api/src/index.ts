import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { config } from "./config.js";
import { pool } from "./db.js";
import { migrate } from "./migrate.js";
import { claimFaucet } from "./faucet.js";
import { startRecovery } from "./recover.js";
import { clientIp, isAdmin, siteOnly } from "./access.js";
import { mkdirSync } from "node:fs";
import { startEvidenceCompaction } from "./evidence.js";
import { EVIDENCE_DIR, createBattle, createGroup, modelFor, setGroupWinner, setOutcome, validateGroup, startWorker, stopWorker, validateBattle, workerStatus, type Metric } from "./battles.js";
import { getTopStreams } from "./twitch.js";
import { knownMarkets, pricesFor } from "./prices.js";
import { getStats } from "./stats.js";
import { PublicKey } from "@solana/web3.js";
import { TRADING_SHARE, tradingEndOf } from "./outcome.js";
import { resolverSolCached } from "./funds.js";
import { startSlate, stopSlate } from "./slate.js";
import { PROPOSED_OVERDUE_MIN, REVIEW_OVERDUE_MIN, SOL_WARN_DEFAULT, healthWarnings } from "./healthCore.js";
import { withdrawAllLp } from "./lp.js";
import { confirmCreatorBattle, openCreatorBattle, quoteCreatorBattle } from "./creatorBattles.js";
import { withTimeout } from "./solana.js";

const app = new Hono();

let creating = false;

/** Simple per-IP limit for the public API (fixed 1-minute window, in memory — one replica). */
const RATE_PER_MIN = Number(process.env.RATE_PER_MIN ?? 240);
const hits = new Map<string, { n: number; reset: number }>();
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, 60_000).unref();
const ORIGINS = (process.env.CORS_ORIGINS ?? "http://localhost:3000").split(",").map((o) => o.trim()).filter(Boolean);
// CORS first, so 429s also carry CORS headers (the browser shows "slow down", not a CORS error).
// Requests that change something (create a battle, faucet, settle) — shutdown waits for them, see below.
let inflight = 0;
app.use("*", async (c, next) => {
  if (c.req.method === "GET" || c.req.method === "OPTIONS") return next();
  inflight++;
  try { await next(); } finally { inflight--; }
});
// Only the website's server (and admin calls) once API_PROXY_SECRET is set — see access.ts.
app.use("*", siteOnly());
app.use("*", cors({ origin: (o) => (ORIGINS.includes(o) ? o : null), allowHeaders: ["content-type", "x-admin-token"] }));
app.use("*", async (c, next) => {
  if (c.req.path === "/health") return next(); // platform healthcheck
  const ip = clientIp(c) ?? "unknown";
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.reset < now) hits.set(ip, { n: 1, reset: now + 60_000 });
  else if (++h.n > RATE_PER_MIN) {
    c.header("retry-after", String(Math.ceil((h.reset - now) / 1000)));
    return c.json({ error: "too many requests — slow down" }, 429);
  }
  return next();
});

// Never leak internals (SQL, RPC, upstream bodies) to clients.
app.onError((e, c) => {
  console.error(`[api] ${c.req.method} ${c.req.path}:`, e);
  return c.json({ error: "internal error" }, 500);
});

/** Root: say what this is (it's the API — the app lives at hypewar.fun). */
app.get("/", (c) =>
  c.json({
    name: "Hypewar API",
    about: "Prediction markets on Twitch creator battles, settled on Solana (pm-AMM, devnet) from official Twitch data.",
    app: "https://hypewar.fun",
    repo: "https://github.com/joseneves-dev/hypewar",
    endpoints: ["GET /health", "GET /battles", "GET /battles/:id", "GET /prices?addrs=a,b", "GET /stats", "GET /twitch/live", "GET /evidence/<battle>/<file>.json", "POST /faucet", "POST /create/quote", "POST /create/open", "POST /create/:id/confirm"],
    markets: "battles (a vs b) and over/under (one channel vs a line); metric peak_viewers or follower_gain",
  }),
);

app.get("/health", async (c) => {
  const db = await pool.query("SELECT 1 AS ok").then(() => true).catch(() => false);
  // The worker finishes a tick every minute or so; none for 15 minutes means it is stuck (end readings would be missed).
  const w = workerStatus();
  const worker = process.env.WORKER === "off" ? "off" : Date.now() - w.lastTickEndedAt > 15 * 60_000 ? "stalled" : "ok";
  const ok = db && worker !== "stalled";
  // Extra facts and warnings: reported, never a reason for a non-200 (Railway restarts the service on one).
  // The overdue count is bounded: a slow DB must not make the healthcheck itself time out (Railway would restart).
  let overdueError: string | undefined;
  const [sol, overdue] = await Promise.all([
    resolverSolCached(),
    db ? withTimeout(overdueBattlesCached(), OVERDUE_TIMEOUT_MS, "overdue count").catch((e) => {
      const timedOut = /timed out/.test((e as Error).message);
      overdueError = timedOut ? `could not count overdue battles (timed out after ${OVERDUE_TIMEOUT_MS / 1000} s)` : undefined;
      console.warn(`[health] overdue count failed: ${(e as Error).message}`);
      return null;
    }) : null,
  ]);
  const solWarnBelow = Number(process.env.HEALTH_SOL_WARN ?? SOL_WARN_DEFAULT);
  const warnings = healthWarnings({ resolverSol: sol.sol, resolverSolError: sol.error, overdue, overdueError, solWarnBelow });
  return c.json({ ok, db, worker, programId: config.pmAmmProgramId.toBase58(), resolverSol: sol, overdue, warnings }, ok ? 200 : 503);
});

const OVERDUE_TIMEOUT_MS = 2_000;
/** /health is public: reuse one overdue count for 30 s (and share an in-flight one) so repeated hits can't tie up the pool. */
let overdueCache: { at: number; p: Promise<{ proposed: number; review: number }> } | null = null;
function overdueBattlesCached(): Promise<{ proposed: number; review: number }> {
  if (overdueCache && Date.now() - overdueCache.at < 30_000) return overdueCache.p;
  const p = overdueBattles();
  overdueCache = { at: Date.now(), p };
  p.catch(() => { if (overdueCache?.p === p) overdueCache = null; });
  return p;
}
/** Battles stuck after their end: proposed but not resolved on-chain long after they could be (dispute window and
 *  on-chain trading end both over — trading ends at 90% of the battle, at least 5 min after the start; see
 *  outcome.ts tradingEndOf), or waiting in review for an admin. */
async function overdueBattles(): Promise<{ proposed: number; review: number }> {
  const { rows } = await pool.query<{ proposed: number; review: number }>(
    `SELECT
       count(*) FILTER (WHERE m.status = 'proposed' AND r.finalized_at IS NULL AND GREATEST(r.dispute_until,
         m.start_ts + GREATEST(interval '300 seconds', (m.end_ts - m.start_ts) * ${TRADING_SHARE})) < now() - $1::interval)::int AS proposed,
       count(*) FILTER (WHERE m.status = 'review' AND COALESCE(r.proposed_at, m.end_ts) < now() - $2::interval)::int AS review
     FROM markets m LEFT JOIN resolutions r ON r.market_id = m.id WHERE m.status IN ('proposed', 'review')`,
    [`${PROPOSED_OVERDUE_MIN} minutes`, `${REVIEW_OVERDUE_MIN} minutes`]);
  return rows[0];
}

/** Real battles with their latest values and resolution (newest first). Cached 20 s; when it expires, the first
 *  request rebuilds it and every request arriving meanwhile waits for that same rebuild (not one each). */
let battlesCache: { at: number; data: unknown } | null = null;
let battlesLoading: Promise<unknown> | null = null;
app.get("/battles", async (c) => {
  if (battlesCache && Date.now() - battlesCache.at < 20_000) return c.json(battlesCache.data);
  battlesLoading ??= loadBattles().finally(() => { battlesLoading = null; });
  try {
    return c.json(await battlesLoading);
  } catch (e) {
    if (!battlesCache) throw e;
    console.warn(`[api] /battles rebuild failed, serving the last copy: ${(e as Error).message}`);
    return c.json(battlesCache.data);
  }
});
async function loadBattles() {
  const { rows } = await pool.query(`
    SELECT m.*, r.outcome, r.dispute_until, r.memo_sig AS end_memo_sig, r.resolve_sig, r.finalized_at, r.override_reason,
      (SELECT json_object_agg(side, value) FROM (SELECT DISTINCT ON (side) side, value FROM snapshots s WHERE s.market_id = m.id ORDER BY side, taken_at DESC) x) AS latest,
      -- Per side within the scoring window: peak, first and last reading — so lists can show the real score (peak so
      -- far / followers gained) without loading every snapshot. Same window as settlement: up to 2 min after the end,
      -- or the end reading itself if it was taken up to 3 min after (outcome.ts endReadingLate).
      (SELECT json_object_agg(side, json_build_object('max', mx, 'first', f, 'last', l)) FROM (
         SELECT side, max(value) AS mx, (array_agg(value ORDER BY taken_at))[1] AS f, (array_agg(value ORDER BY taken_at DESC))[1] AS l
         FROM snapshots s WHERE s.market_id = m.id AND s.taken_at <= GREATEST(m.end_ts + interval '2 minutes',
           COALESCE((SELECT e.taken_at FROM snapshots e WHERE e.market_id = m.id AND e.sha256 = r.evidence_sha256
             AND e.taken_at <= m.end_ts + interval '3 minutes' LIMIT 1), m.end_ts)) GROUP BY side) y) AS score,
      -- Go-live: the first stream start at or before the deadline (unix s), null if none.
      CASE WHEN m.kind = 'go_live' THEN (SELECT min(s.value::numeric) FROM snapshots s WHERE s.market_id = m.id AND s.side = 'a'
        AND s.value::numeric > 0 AND s.value::numeric <= extract(epoch FROM m.end_ts)) END AS live_since
    FROM markets m LEFT JOIN resolutions r ON r.market_id = m.id
    WHERE m.market_pda IS NOT NULL AND m.status <> 'draft' AND m.hidden_at IS NULL ORDER BY m.created_at DESC LIMIT 1000`);
  // Live model odds for battles still running (cheap: a few hundred rows each).
  for (const r of rows) if (r.status === "open") r.model = await modelFor({ id: r.id, metric: r.metric as Metric, end_ts: r.end_ts, kind: r.kind, rule: r.rule }).catch(() => null);
  battlesCache = { at: Date.now(), data: rows };
  return rows;
}

/** Battles taken off the site: just enough for My bets to keep showing (and claiming) a ticket bought before.
 *  No channel names or pictures: a battle can be hidden because the streamer asked to be removed. */
app.get("/battles/removed", async (c) => {
  const { rows } = await pool.query(
    `SELECT m.id, m.market_pda, m.kind, m.metric, (m.side_b IS NOT NULL) AS two_sided, m.start_ts, m.end_ts, m.status, r.outcome, r.resolve_sig
     FROM markets m LEFT JOIN resolutions r ON r.market_id = m.id
     WHERE m.market_pda IS NOT NULL AND m.status <> 'draft' AND m.hidden_at IS NOT NULL ORDER BY m.id`);
  return c.json(rows);
});

/** One battle: row, resolution, snapshot series (evidence fields on memo readings) and model odds. */
app.get("/battles/:id", async (c) => {
  const id = c.req.param("id");
  if (!/^\d+$/.test(id) && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id)) return c.json({ error: "not found" }, 404);
  const { rows } = await pool.query(
    `SELECT m.*, r.outcome, r.dispute_until, r.memo_sig AS end_memo_sig, r.resolve_sig, r.finalized_at, r.override_reason
     FROM markets m LEFT JOIN resolutions r ON r.market_id = m.id WHERE m.id::text = $1 OR m.market_pda = $1`, [id]);
  if (!rows[0] || rows[0].hidden_at || rows[0].status === "draft") return c.json({ error: "not found" }, 404);
  const { rows: snaps } = await pool.query(
    "SELECT side, value, taken_at, raw_path, sha256, memo_sig FROM snapshots WHERE market_id = $1 ORDER BY taken_at", [rows[0].id]);
  if (snaps.length > 1200) {
    // Thin by reading time (battles store a/b rows per reading, over/under only a), always keeping memo readings.
    const times = [...new Set(snaps.map((s) => String(s.taken_at)))];
    const step = Math.ceil(snaps.length / 1200);
    const keepT = new Set(times.filter((_, i) => i % step === 0));
    const keep = snaps.filter((s) => s.memo_sig || keepT.has(String(s.taken_at)));
    snaps.length = 0;
    snaps.push(...keep);
  }
  const model = await modelFor({ id: rows[0].id, metric: rows[0].metric as Metric, end_ts: rows[0].end_ts, kind: rows[0].kind, rule: rows[0].rule }).catch(() => null);
  // Evidence fields only on memo-anchored readings (what the page shows); every reading's raw file + hash stays
  // public at /markets/:id/snapshots. Cuts the response ~4× for a page that polls it every 15 s.
  const slim = snaps.map((s) => (s.memo_sig ? s : { side: s.side, value: s.value, taken_at: s.taken_at }));
  return c.json({ ...rows[0], snapshots: slim, model });
});

app.get("/markets/:id/snapshots", async (c) => {
  if (!/^\d+$/.test(c.req.param("id"))) return c.json({ error: "not found" }, 404);
  const { rows } = await pool.query(
    `SELECT s.side, s.value, s.taken_at, s.raw_path, s.sha256 FROM snapshots s JOIN markets m ON m.id = s.market_id
     WHERE s.market_id = $1 AND m.hidden_at IS NULL ORDER BY s.taken_at`,
    [c.req.param("id")],
  );
  return c.json(rows);
});

/** Traction read from Solana: battles, trades, unique wallets, volume, claims (cached 5 min). */
app.get("/stats", async (c) => {
  const s = await getStats();
  if (!s) { c.header("Retry-After", "30"); return c.json({ warming: true, message: "Counting every market from Solana — try again in a minute." }, 503); }
  return c.json(s);
});

/** On-chain YES prices for up to 60 pm-AMM markets: GET /prices?addrs=a,b,c (cached 60 s). */
app.get("/prices", async (c) => {
  const allowed = await knownMarkets();
  // Only markets we know (real battles + demo): random addresses would each cost an RPC call.
  const addrs = [...new Set((c.req.query("addrs") ?? "").split(",").map((x) => x.trim()).filter((x) => allowed.has(x)))].slice(0, 60);
  return c.json(await pricesFor(addrs));
});

/** Live Twitch channels right now — to pick battle opponents.
 *  Protects the Twitch quota the worker depends on: always fetches the top 100 per language (so `first` never
 *  causes a new upstream call), caches each language 60 s, and allows at most LIVE_UPSTREAM_PER_MIN upstream
 *  calls a minute in total (otherwise serves the stale copy or 503). */
type LiveRow = { login: string; name: string; viewers: number; game: string; since: string };
const liveCache = new Map<string, { at: number; data: LiveRow[] }>();
const LIVE_UPSTREAM_PER_MIN = 6;
let liveCalls: number[] = [];
app.get("/twitch/live", async (c) => {
  const first = Math.min(100, Math.max(1, Math.floor(Number(c.req.query("first") ?? 20)) || 20));
  const lang = c.req.query("language");
  const language = lang && /^[a-z]{2}$/.test(lang) ? lang : undefined;
  const key = language ?? "";
  const cached = liveCache.get(key);
  if (cached && Date.now() - cached.at < 60_000) return c.json(cached.data.slice(0, first));
  liveCalls = liveCalls.filter((t) => Date.now() - t < 60_000);
  if (liveCalls.length >= LIVE_UPSTREAM_PER_MIN) {
    if (cached) return c.json(cached.data.slice(0, first));
    c.header("retry-after", "30");
    return c.json({ error: "busy — retry shortly" }, 503);
  }
  liveCalls.push(Date.now());
  const r = await getTopStreams(100, language);
  const data = r.body.data.map((s) => ({ login: s.user_login, name: s.user_name, viewers: s.viewer_count, game: s.game_name, since: s.started_at }));
  if (liveCache.size >= 30 && !liveCache.has(key)) liveCache.delete(liveCache.keys().next().value!);
  liveCache.set(key, { at: Date.now(), data });
  return c.json(data.slice(0, first));
});

/** Admin: create a real battle. Header `x-admin-token` must match ADMIN_TOKEN. */
app.post("/battles", async (c) => {
  if (!isAdmin(c.req.header("x-admin-token"))) return c.json({ error: "forbidden" }, 403);
  const body = await c.req.json().catch(() => ({}));
  let input;
  try {
    input = validateBattle(body);
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400);
  }
  if (creating) return c.json({ error: "another battle is being created — retry in a few seconds" }, 429);
  creating = true;
  try {
    return c.json(await createBattle(input));
  } catch (e) {
    const msg = (e as Error).message;
    console.warn(`[api] create battle failed: ${msg}`);
    // Input problems are safe to echo (admin-only route); chain/RPC internals stay in the logs.
    if (/^(Twitch channel not found|line \d+ is already reached)/.test(msg)) return c.json({ error: msg }, 400);
    // Admin-only route: the (shortened) cause helps the operator; nothing secret is in these messages.
    return c.json({ error: `Could not create the battle: ${msg.slice(0, 300)}` }, 400);
  } finally {
    creating = false;
  }
});

/** Creator battles (creatorBattles.ts): anyone backs a battle with their own mUSDC. Quotes call Twitch, so they are
 *  limited per network on top of the global limit. */
const quoteHits = new Map<string, { n: number; reset: number }>();
const QUOTES_PER_10_MIN = 30;
function quoteAllowed(ip: string, now: number) {
  for (const [k, v] of quoteHits) if (v.reset < now) quoteHits.delete(k);
  const h = quoteHits.get(ip) ?? { n: 0, reset: now + 600_000 };
  quoteHits.set(ip, h);
  return ++h.n <= QUOTES_PER_10_MIN;
}
/** The request body if it is a JSON object, else {} (null, arrays and broken JSON get the usual "missing field" 400). */
const jsonObject = (c: { req: { json: () => Promise<unknown> } }) =>
  c.req.json().then((b) => (b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {}), () => ({}));
app.post("/create/quote", bodyLimit({ maxSize: 4 * 1024, onError: (c) => c.json({ error: "request too large" }, 413) }), async (c) => {
  const ip = clientIp(c) ?? "unknown";
  const now = Date.now();
  if (!quoteAllowed(ip, now)) { c.header("retry-after", "600"); return c.json({ error: "too many requests — wait a few minutes" }, 429); }
  const r = await quoteCreatorBattle(await jsonObject(c));
  return r.ok ? c.json(r) : c.json({ error: r.error }, r.status as 400);
});
app.post("/create/open", bodyLimit({ maxSize: 4 * 1024, onError: (c) => c.json({ error: "request too large" }, 413) }), async (c) => {
  // Opening checks the channels on Twitch again: it counts toward the same per-network allowance as quotes.
  if (!quoteAllowed(clientIp(c) ?? "unknown", Date.now())) { c.header("retry-after", "600"); return c.json({ error: "too many requests — wait a few minutes" }, 429); }
  const r = await openCreatorBattle(await jsonObject(c), clientIp(c));
  return r.ok ? c.json(r) : c.json({ error: r.error }, r.status as 400);
});
app.post("/create/:id/confirm", async (c) => {
  const r = await confirmCreatorBattle(c.req.param("id"));
  if (r.ok && r.status === "open") battlesCache = null;
  return r.ok ? c.json(r) : c.json({ error: r.error }, r.status as 400);
});

/** Admin: take a battle off the site (wrong channel, or a streamer asked to be removed) — {"hidden": false} puts it
 *  back. Hiding also pulls the house's liquidity, so nobody can keep trading it on-chain; it still settles as usual. */
app.post("/battles/:id/hide", async (c) => {
  if (!isAdmin(c.req.header("x-admin-token"))) return c.json({ error: "forbidden" }, 403);
  const id = c.req.param("id");
  if (!/^\d+$/.test(id)) return c.json({ error: "invalid battle id" }, 400);
  const body = await c.req.json<{ hidden?: boolean; reason?: string }>().catch(() => ({}) as { hidden?: boolean; reason?: string });
  const hide = body.hidden !== false;
  // A creator battle's pool is the creator's, not the house's: hiding can't close it (the house has no liquidity to
  // pull, so it stays tradeable on-chain), and a hidden battle drops out of the creator's "Battles you created", so they
  // couldn't pull or collect their mUSDC any more. Refuse; it still settles from Twitch data as usual.
  if (hide) {
    const cr = await pool.query<{ creator: string | null }>("SELECT creator FROM markets WHERE id = $1", [id]);
    if (cr.rows[0]?.creator) return c.json({ error: "This is a creator's battle: hiding it wouldn't close their pool and would take away their controls to pull and collect it. Ask the creator to pull their pool instead." }, 409);
  }
  const { rows } = await pool.query<{ market_pda: string | null; kind: string; status: string; start_ts: Date; end_ts: Date }>(
    `UPDATE markets SET hidden_at = ${hide ? "now()" : "NULL"}, hidden_reason = $2 WHERE id = $1 RETURNING market_pda, kind, status, start_ts, end_ts`,
    [id, hide ? (body.reason ?? "hidden by admin").slice(0, 200) : null]);
  if (!rows[0]) return c.json({ error: "not found" }, 404);
  battlesCache = null;
  hiddenIds = null;
  if (!hide) return c.json({ ok: true, hidden: false });
  const m = rows[0];
  // Group legs share one pool per leg but settle together — leave their liquidity alone.
  if (!m.market_pda || m.kind === "group_leg" || tradingEndOf(m) <= Date.now() + 60_000) return c.json({ ok: true, hidden: true, liquidity: "left (trading over or group leg)" });
  try {
    return c.json({ ok: true, hidden: true, liquidity: (await withdrawAllLp(new PublicKey(m.market_pda))) ?? "none left" });
  } catch (e) {
    return c.json({ ok: true, hidden: true, liquidity: `pull failed, retry: ${(e as Error).message.slice(0, 200)}` });
  }
});

/** Admin: decide a battle in 'review' (tie / missing data) or override during the dispute window. */
app.post("/battles/:id/outcome", async (c) => {
  if (!isAdmin(c.req.header("x-admin-token"))) return c.json({ error: "forbidden" }, 403);
  const body = await c.req.json<{ outcome?: string; reason?: string }>().catch(() => ({}) as { outcome?: string; reason?: string });
  if (body.outcome !== "yes" && body.outcome !== "no") return c.json({ error: "outcome must be yes or no" }, 400);
  try {
    await setOutcome(c.req.param("id"), body.outcome, (body.reason ?? "admin decision").slice(0, 200));
    return c.json({ ok: true, note: "resolves on-chain at the next worker tick" });
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400);
  }
});

/** Admin: "Who peaks highest" group (3–6 channels, one pm-AMM leg each). */
app.post("/groups", async (c) => {
  if (!isAdmin(c.req.header("x-admin-token"))) return c.json({ error: "forbidden" }, 403);
  const body = await c.req.json().catch(() => ({}));
  let input;
  try { input = validateGroup(body); } catch (e) { return c.json({ error: (e as Error).message }, 400); }
  if (creating) return c.json({ error: "another battle is being created — retry in a few seconds" }, 429);
  creating = true;
  try {
    return c.json(await createGroup(input));
  } catch (e) {
    const msg = (e as Error).message;
    console.warn(`[api] create group failed: ${msg}`);
    return c.json({ error: `Could not create the group: ${msg.slice(0, 300)}` }, 400);
  } finally {
    creating = false;
  }
});

/** Admin: winning leg of a group in review, or override during the dispute window. */
app.post("/groups/:pda/winner", async (c) => {
  if (!isAdmin(c.req.header("x-admin-token"))) return c.json({ error: "forbidden" }, 403);
  const body = await c.req.json<{ leg?: number; reason?: string }>().catch(() => ({}) as { leg?: number; reason?: string });
  if (!Number.isInteger(body.leg)) return c.json({ error: "leg must be an integer" }, 400);
  try {
    await setGroupWinner(c.req.param("pda"), body.leg!, (body.reason ?? "admin decision").slice(0, 200));
    return c.json({ ok: true, note: "resolves on-chain at the next worker tick" });
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400);
  }
});

// A wallet address is ~44 characters: refuse big bodies before reading them into memory.
app.post("/faucet", bodyLimit({ maxSize: 4 * 1024, onError: (c) => c.json({ error: "request too large" }, 413) }), async (c) => {
  const body = await c.req.json<{ wallet?: string }>().catch(() => ({}) as { wallet?: string });
  if (!body.wallet) return c.json({ error: "wallet is required" }, 400);
  const r = await claimFaucet(body.wallet, clientIp(c));
  if (!r.ok) return c.json({ error: r.error }, r.status as 400 | 429 | 502);
  return c.json(r);
});

// Raw API responses kept as public evidence (their sha256 is posted on Solana).
// Hidden battles' files are not served either: hiding a battle a streamer asked to be removed must take their raw
// Twitch data (channel name, stream title) off the site too. Ids cached 30 s, cleared when an admin hides one.
let hiddenIds: { at: number; ids: Set<string> } | null = null;
async function hiddenBattle(id: string): Promise<boolean> {
  if (!hiddenIds || Date.now() - hiddenIds.at > 30_000) {
    try {
      const { rows } = await pool.query<{ id: string }>("SELECT id FROM markets WHERE hidden_at IS NOT NULL");
      hiddenIds = { at: Date.now(), ids: new Set(rows.map((r) => String(r.id))) };
    } catch (e) {
      if (!hiddenIds) throw e; // no list at all: refuse rather than serve a hidden battle's file
    }
  }
  return hiddenIds!.ids.has(id);
}
app.use("/evidence/*", async (c, next) => {
  if (await hiddenBattle(c.req.path.split("/")[2] ?? "")) return c.json({ error: "not found" }, 404);
  return next();
});
app.use("/evidence/*", serveStatic({ root: EVIDENCE_DIR, rewriteRequestPath: (p) => p.replace(/^\/evidence/, "") }));

mkdirSync(EVIDENCE_DIR, { recursive: true });
if (process.env.API_PROXY_SECRET && process.env.API_PROXY_SECRET.length < 16) console.warn("[api] API_PROXY_SECRET is under 16 characters: it never matches, so the website is refused too");
if (process.env.NODE_ENV === "production" && !process.env.TRUST_PROXY) console.warn("[api] TRUST_PROXY is not set: behind a proxy every faucet user shares one IP limit");
await migrate();
const server = serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`[api] listening on :${info.port}`);
});
// Railway stops the old container with SIGTERM on every deploy. Exit 0, so a normal redeploy isn't reported as
// "Deployment crashed" (npm used to turn the signal into an error exit). Before exiting: no new requests or worker
// ticks, and up to 8 s for in-flight work. The DB pool stays open until the exit: a request that has just created a
// market on-chain must still be able to record it (ending the pool first would orphan it).
const shutdown = async (sig: string) => {
  console.log(`[api] ${sig}: shutting down`);
  server.close();
  const until = Date.now() + 8_000;
  await Promise.all([stopWorker(8_000), stopSlate(8_000)]);
  while (inflight > 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
  process.exit(0);
};
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));
if (process.env.WORKER !== "off") {
  startWorker(Number(process.env.SNAPSHOT_SECONDS ?? 60) * 1000);
  startEvidenceCompaction();
  startSlate(); // daily slate of battles, only with AUTO_SLATE=1
  startRecovery(); // the house's mUSDC back from battles whose liquidity was pulled early
}
// Warm /stats so the first visitor after a deploy does not wait for a full pass over Solana.
setTimeout(() => { void getStats(); }, 20_000).unref(); // starts the first pass; failures are logged inside
