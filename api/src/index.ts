import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { config } from "./config.js";
import { pool } from "./db.js";
import { migrate } from "./migrate.js";
import { claimFaucet } from "./faucet.js";
import { createBattle, startWorker, type Metric } from "./battles.js";
import { getTopStreams } from "./twitch.js";

const app = new Hono();
app.use("*", cors());

app.get("/health", async (c) => {
  const db = await pool.query("SELECT 1 AS ok").then(() => true).catch(() => false);
  return c.json({ ok: db, db, rpc: config.rpcUrl, programId: config.pmAmmProgramId.toBase58() }, db ? 200 : 503);
});

/** Real battles with their latest values and resolution (newest first). */
app.get("/battles", async (c) => {
  const { rows } = await pool.query(`
    SELECT m.*, r.outcome, r.dispute_until, r.memo_sig AS end_memo_sig, r.resolve_sig, r.finalized_at, r.override_reason,
      (SELECT json_object_agg(side, value) FROM (SELECT DISTINCT ON (side) side, value FROM snapshots s WHERE s.market_id = m.id ORDER BY side, taken_at DESC) x) AS latest
    FROM markets m LEFT JOIN resolutions r ON r.market_id = m.id
    WHERE m.market_pda IS NOT NULL ORDER BY m.created_at DESC LIMIT 50`);
  return c.json(rows);
});

/** One battle: row, resolution, full snapshot series and evidence (start/end memos). */
app.get("/battles/:id", async (c) => {
  const id = c.req.param("id");
  const { rows } = await pool.query(
    `SELECT m.*, r.outcome, r.dispute_until, r.memo_sig AS end_memo_sig, r.resolve_sig, r.finalized_at, r.override_reason
     FROM markets m LEFT JOIN resolutions r ON r.market_id = m.id WHERE m.id::text = $1 OR m.market_pda = $1`, [id]);
  if (!rows[0]) return c.json({ error: "not found" }, 404);
  const { rows: snaps } = await pool.query(
    "SELECT side, value, taken_at, raw_path, sha256, memo_sig FROM snapshots WHERE market_id = $1 ORDER BY taken_at", [rows[0].id]);
  return c.json({ ...rows[0], snapshots: snaps });
});

app.get("/markets/:id/snapshots", async (c) => {
  const { rows } = await pool.query(
    "SELECT side, value, taken_at, raw_path, sha256 FROM snapshots WHERE market_id = $1 ORDER BY taken_at",
    [c.req.param("id")],
  );
  return c.json(rows);
});

/** Live Twitch channels right now — to pick battle opponents. */
app.get("/twitch/live", async (c) => {
  const r = await getTopStreams(Number(c.req.query("first") ?? 20), c.req.query("language") || undefined);
  return c.json(r.body.data.map((s) => ({ login: s.user_login, name: s.user_name, viewers: s.viewer_count, game: s.game_name, since: s.started_at })));
});

/** Admin: create a real battle. Header `x-admin-token` must match ADMIN_TOKEN. */
app.post("/battles", async (c) => {
  if (!process.env.ADMIN_TOKEN || c.req.header("x-admin-token") !== process.env.ADMIN_TOKEN) return c.json({ error: "forbidden" }, 403);
  const b = await c.req.json<{ a: string; b: string; metric?: Metric; minutes?: number; liquidity?: number }>();
  try {
    return c.json(await createBattle({ a: b.a, b: b.b, metric: b.metric ?? "peak_viewers", minutes: b.minutes ?? 60, liquidity: b.liquidity }));
  } catch (e) {
    return c.json({ error: (e as Error).message }, 400);
  }
});

app.post("/faucet", async (c) => {
  const body = await c.req.json<{ wallet?: string }>().catch(() => ({}) as { wallet?: string });
  if (!body.wallet) return c.json({ error: "wallet is required" }, 400);
  const r = await claimFaucet(body.wallet);
  if (!r.ok) return c.json({ error: r.error }, r.status as 400 | 429 | 502);
  return c.json(r);
});

// Raw API responses kept as public evidence (their sha256 is posted on Solana).
app.use("/evidence/*", serveStatic({ root: "./" }));

await migrate();
serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`[api] listening on :${info.port}`);
});
if (process.env.WORKER !== "off") startWorker(Number(process.env.SNAPSHOT_SECONDS ?? 60) * 1000);
