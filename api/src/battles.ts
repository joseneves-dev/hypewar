// Real Twitch battles: create (pm-AMM market + DB row), snapshot (official Helix data,
// raw JSON kept as evidence, sha256 posted on Solana with a Memo), and settle
// (end snapshot -> outcome -> dispute window -> pm-AMM resolve).
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createMemoInstruction } from "@solana/spl-memo";
import { pool } from "./db.js";
import { connection, resolverClient } from "./solana.js";
import { getFollowerTotal, getStreams, getUsers } from "./twitch.js";

export type Metric = "peak_viewers" | "follower_gain";
export const EVIDENCE_DIR = path.resolve("evidence");
const DISPUTE_MINUTES = Number(process.env.DISPUTE_MINUTES ?? 60);

export interface SideInfo { login: string; id: string; displayName: string; image: string }
interface MarketRow {
  id: string; market_pda: string; metric: Metric; side_a: SideInfo; side_b: SideInfo;
  start_ts: Date; end_ts: Date; status: string;
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Post a short Memo on Solana from the resolver wallet; returns the tx signature. */
export async function postMemo(text: string): Promise<string> {
  const { kp } = await resolverClient();
  const tx = new Transaction().add(createMemoInstruction(text, [kp.publicKey]));
  return sendAndConfirmTransaction(connection, tx, [kp], { commitment: "confirmed" });
}

/**
 * Starting YES price from the live numbers, so the market doesn't open at a free 50/50
 * when one side is clearly ahead. Peak viewers: A's share of current viewers, pulled
 * 20% toward even (the peak can still change) and clamped to 15–85%. Follower gain
 * starts at 0 for both sides, so it opens at 50%.
 */
export async function seedPriceBps(metric: Metric, loginA: string, loginB: string): Promise<number> {
  if (metric !== "peak_viewers") return 5000;
  const r = await getStreams([loginA, loginB]).catch(() => null);
  const v = (l: string) => r?.body.data.find((s) => s.user_login === l)?.viewer_count ?? 0;
  const a = v(loginA);
  const b = v(loginB);
  if (a + b === 0) return 5000;
  const p = 0.5 + (a / (a + b) - 0.5) * 0.8;
  return Math.round(Math.min(0.85, Math.max(0.15, p)) * 10_000);
}

/** Create a battle: look up both channels, open a pm-AMM market, store it. */
export async function createBattle(opts: { a: string; b: string; metric: Metric; minutes: number; liquidity?: number; startPriceBps?: number }) {
  const users = (await getUsers([opts.a.toLowerCase(), opts.b.toLowerCase()])).body.data;
  const find = (l: string) => users.find((u) => u.login === l.toLowerCase());
  const ua = find(opts.a);
  const ub = find(opts.b);
  if (!ua || !ub) throw new Error(`Twitch channel not found: ${!ua ? opts.a : opts.b}`);
  const side = (u: typeof ua): SideInfo => ({ login: u.login, id: u.id, displayName: u.display_name, image: u.profile_image_url });

  const { client } = await resolverClient();
  const label = opts.metric === "peak_viewers" ? "peak" : "followers";
  const startPriceBps = opts.startPriceBps ?? (await seedPriceBps(opts.metric, ua.login, ub.login));
  const res = await client.send.createMarket({
    name: `HW ${ua.login} v ${ub.login} ${label}`.slice(0, 32),
    durationSecs: Math.max(300, Math.round(opts.minutes * 60)),
    initialPriceBps: startPriceBps,
    depositUsdc: opts.liquidity ?? 100,
  });
  const pda = String(res.marketPda);
  const start = new Date();
  const end = new Date(start.getTime() + Math.max(300, Math.round(opts.minutes * 60)) * 1000);
  const title = `${ua.display_name} vs ${ub.display_name}`;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO markets (market_pda, kind, title, platform, metric, side_a, side_b, rule, start_ts, end_ts, affiliated, status)
     VALUES ($1, 'live_battle', $2, 'twitch', $3, $4, $5, $6, $7, $8, false, 'open') RETURNING id`,
    [pda, title, opts.metric, side(ua), side(ub), { type: opts.metric === "peak_viewers" ? "peak" : "delta_abs" }, start, end],
  );
  const id = rows[0].id;
  await snapshotMarket(id, { memo: "start" });
  return { id, pda, title, end };
}

/** Read both sides' metric from Helix, save raw evidence, insert snapshot rows. */
export async function snapshotMarket(marketId: string, opts: { memo?: "start" | "end" } = {}) {
  const { rows } = await pool.query<MarketRow>("SELECT * FROM markets WHERE id = $1", [marketId]);
  const m = rows[0];
  if (!m) throw new Error(`market ${marketId} not found`);
  const t = new Date();
  const dir = path.join(EVIDENCE_DIR, String(m.id));
  await mkdir(dir, { recursive: true });

  let values: Record<"a" | "b", number>;
  let raw: string;
  let source: string;
  if (m.metric === "peak_viewers") {
    const r = await getStreams([m.side_a.login, m.side_b.login]);
    const v = (login: string) => r.body.data.find((s) => s.user_login === login)?.viewer_count ?? 0; // offline = 0
    values = { a: v(m.side_a.login), b: v(m.side_b.login) };
    raw = r.raw;
    source = r.url;
  } else {
    const [ra, rb] = await Promise.all([getFollowerTotal(m.side_a.id), getFollowerTotal(m.side_b.id)]);
    values = { a: ra.body.total, b: rb.body.total };
    raw = JSON.stringify({ a: JSON.parse(ra.raw), b: JSON.parse(rb.raw) });
    source = `${ra.url} | ${rb.url}`;
  }
  const doc = JSON.stringify({ market: m.market_pda, metric: m.metric, takenAt: t.toISOString(), source, values, response: JSON.parse(raw) });
  const hash = sha256(doc);
  const file = `${t.getTime()}.json`;
  await writeFile(path.join(dir, file), doc);
  const rawPath = `/evidence/${m.id}/${file}`;

  let memoSig: string | null = null;
  if (opts.memo) {
    memoSig = await postMemo(`hypewar:${opts.memo}:${m.market_pda}:a=${values.a}:b=${values.b}:sha256=${hash}`).catch((e) => {
      console.warn(`[battles] memo failed for ${m.id}: ${(e as Error).message}`);
      return null;
    });
  }
  for (const side of ["a", "b"] as const) {
    await pool.query("INSERT INTO snapshots (market_id, side, value, taken_at, raw_path, sha256, memo_sig) VALUES ($1,$2,$3,$4,$5,$6,$7)", [m.id, side, values[side], t, rawPath, hash, memoSig]);
  }
  return { values, hash, rawPath, memoSig };
}

/** Outcome from stored snapshots: peak = max per side, follower_gain = last - first. */
async function computeOutcome(m: MarketRow) {
  const { rows } = await pool.query<{ side: "a" | "b"; value: string; taken_at: Date }>(
    "SELECT side, value, taken_at FROM snapshots WHERE market_id = $1 ORDER BY taken_at", [m.id]);
  const series = (s: "a" | "b") => rows.filter((r) => r.side === s).map((r) => Number(r.value));
  const score = (s: "a" | "b") => {
    const v = series(s);
    if (!v.length) return null;
    return m.metric === "peak_viewers" ? Math.max(...v) : v[v.length - 1] - v[0];
  };
  const a = score("a");
  const b = score("b");
  const first = (s: "a" | "b") => series(s)[0] ?? null;
  const last = (s: "a" | "b") => series(s).at(-1) ?? null;
  // pm-AMM markets are binary (no refund leg): a tie or missing data resolves NO and is flagged.
  const outcome: "yes" | "no" = a !== null && b !== null && a > b ? "yes" : "no";
  const flagged = a === null || b === null || a === b;
  return { a, b, outcome, flagged, first, last };
}

/** One tick of the worker: snapshot open markets, propose at end, resolve after the dispute window. */
export async function tick() {
  const now = new Date();
  const { rows } = await pool.query<MarketRow>("SELECT * FROM markets WHERE status IN ('open','proposed') AND market_pda IS NOT NULL ORDER BY end_ts");
  for (const m of rows) {
    try {
      if (m.status === "open" && now < m.end_ts) {
        await snapshotMarket(m.id);
      } else if (m.status === "open") {
        const end = await snapshotMarket(m.id, { memo: "end" });
        const o = await computeOutcome(m);
        const disputeUntil = new Date(Date.now() + DISPUTE_MINUTES * 60_000);
        await pool.query(
          `INSERT INTO resolutions (market_id, value_a_start, value_a_end, value_b_start, value_b_end, outcome, evidence_sha256, memo_sig, dispute_until, override_reason)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (market_id) DO NOTHING`,
          [m.id, o.first("a"), o.last("a"), o.first("b"), o.last("b"), o.outcome, end.hash, end.memoSig, disputeUntil, o.flagged ? "tie or missing data" : null],
        );
        await pool.query("UPDATE markets SET status = 'proposed' WHERE id = $1", [m.id]);
        console.log(`[battles] ${m.id} proposed ${o.outcome} (a=${o.a}, b=${o.b}); dispute until ${disputeUntil.toISOString()}`);
      } else if (m.status === "proposed") {
        const { rows: rr } = await pool.query<{ outcome: "yes" | "no"; dispute_until: Date }>("SELECT outcome, dispute_until FROM resolutions WHERE market_id = $1", [m.id]);
        const r = rr[0];
        if (!r || now < r.dispute_until) continue;
        const { client } = await resolverClient();
        const sig = await client.send.resolveMarket(new PublicKey(m.market_pda), r.outcome);
        await pool.query("UPDATE resolutions SET resolve_sig = $2, finalized_at = now() WHERE market_id = $1", [m.id, sig]);
        await pool.query("UPDATE markets SET status = 'resolved' WHERE id = $1", [m.id]);
        console.log(`[battles] ${m.id} resolved ${r.outcome} on-chain: ${sig}`);
      }
    } catch (e) {
      console.warn(`[battles] tick failed for ${m.id}: ${(e as Error).message}`);
    }
  }
}

let running = false;
export function startWorker(intervalMs = 60_000) {
  const loop = async () => {
    if (running) return;
    running = true;
    try { await tick(); } finally { running = false; }
  };
  setInterval(loop, intervalMs);
  loop();
  console.log(`[battles] worker every ${intervalMs / 1000}s, dispute window ${DISPUTE_MINUTES} min`);
}
