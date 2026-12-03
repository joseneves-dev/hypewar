import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { config } from "./config.js";
import { pool } from "./db.js";
import { migrate } from "./migrate.js";

const app = new Hono();
app.use("*", cors());

app.get("/health", async (c) => {
  const db = await pool.query("SELECT 1 AS ok").then(() => true).catch(() => false);
  return c.json({ ok: db, db, rpc: config.rpcUrl, programId: config.pmAmmProgramId.toBase58() }, db ? 200 : 503);
});

app.get("/markets", async (c) => {
  const { rows } = await pool.query("SELECT * FROM markets ORDER BY end_ts DESC LIMIT 100");
  return c.json(rows);
});

app.get("/markets/:id/snapshots", async (c) => {
  const { rows } = await pool.query(
    "SELECT side, value, taken_at, raw_path, sha256 FROM snapshots WHERE market_id = $1 ORDER BY taken_at",
    [c.req.param("id")],
  );
  return c.json(rows);
});

await migrate();
serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`[api] listening on :${info.port}`);
});
