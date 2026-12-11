// Real Twitch battles: create (pm-AMM market + DB row), snapshot (official Helix data,
// raw JSON kept as evidence, sha256 posted on Solana with a Memo), and settle
// (end snapshot -> outcome -> dispute window -> pm-AMM resolve).
import { createHash } from "node:crypto";
import { PublicKey, Transaction, sendAndConfirmTransaction, ComputeBudgetProgram, type TransactionInstruction } from "@solana/web3.js";
import { createMemoInstruction } from "@solana/spl-memo";
import { inTx, pool } from "./db.js";
import { connection, resolverClient, withTimeout } from "./solana.js";
import { config } from "./config.js";
import { getFollowerTotal, getStreams, getStreamsById, getUsers, type TwitchStream } from "./twitch.js";
import { CU, randomU48 } from "@pm-amm/sdk";
import { fairProbability, type ModelPoint, goLiveProbability, groupProbabilities } from "./model.js";
import { END_GRACE_MS, TRADING_SHARE, decideGroup, decideOutcome, endReadingLate, isNothingToClaim, isPmAmmResolve, lineOf, looksDecided, needsLpPull, tradingEndOf } from "./outcome.js";
import { withdrawAllLp } from "./lp.js";
import { REPRICE_GAP, REPRICE_MAX_MUSDC, repriceMarket } from "./reprice.js";
import { forgetPrice, pricesFor } from "./prices.js";
import { saveEvidence } from "./evidence.js";
import { runLimited } from "./runLimited.js";
import { marketIsHouses } from "./creatorRules.js";
import { claimDecision, type DecisionClaim } from "./decisionClaim.js";

export type Metric = "peak_viewers" | "follower_gain" | "goes_live";
export { EVIDENCE_DIR } from "./evidence.js";
const DISPUTE_MINUTES = Number(process.env.DISPUTE_MINUTES ?? 60);

interface SideInfo { login: string; id: string; displayName: string; image: string }
interface MarketRow {
  id: string; market_pda: string; kind: string; metric: Metric; side_a: SideInfo; side_b: SideInfo | null;
  rule: { type: string; threshold?: number; group_pda?: string; leg?: number; legs?: string[] }; start_ts: Date; end_ts: Date; status: string;
}

/** Only one worker across all API instances: a Postgres advisory lock guards each tick (and admin overrides). */
const LOCK_ID = 7_310_442;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Post a short Memo on Solana from the resolver wallet; returns the tx signature. */
async function postMemo(text: string): Promise<string> {
  const { kp } = await resolverClient();
  const tx = new Transaction().add(createMemoInstruction(text, [kp.publicKey]));
  // Capped so a hung RPC can't stall the worker — 20 s, so many battles ending together don't push the later end readings
  // out of their window (a late-landing memo is harmless: callers treat failure as "no memo").
  return withTimeout(sendAndConfirmTransaction(connection, tx, [kp], { commitment: "confirmed" }), 20_000, "memo");
}

/**
 * Opening YES price from the live numbers, so a market doesn't open at a free 50/50.
 * Uses the same time-aware model as the live "Model odds", clamped to 20–80% so every market opens
 * with real doubt.
 * - peak battles: current viewers of both channels (one reading: the model's prior σ, calibrated on opening odds).
 * - peak over/under: chance the peak reaches the line from current viewers (no widening: a wider σ
 *   would make crossing MORE likely, not less certain).
 * - follower gain (battle or over/under): 50% — at the start both gains are 0 and we don't know the
 *   channel's growth rate yet; the live model takes over from the real gain rate.
 * If Twitch is unavailable: battles open at 50%; over/under creation fails (a fake 0 would misprice it).
 */
async function seedPriceBps(metric: Metric, loginA: string, loginB: string | null, battleSecs = 3600, line?: number): Promise<number> {
  const now = Date.now();
  const end = now + battleSecs * 1000;
  // Opening odds stay inside 20–80% on long battles (one reading says little about days ahead), 10–90% on short
  // ones (≤ 6 h), where the starting gap usually holds (backtest: 20–80% made 3 h openings worse, 0.334 → 0.398).
  const cap = battleSecs <= 6 * 3600 ? 0.9 : 0.8;
  const clamp = (p: number) => Math.round(Math.min(cap, Math.max(1 - cap, p)) * 10_000);
  if (metric !== "peak_viewers") return 5000;
  const r = await getStreams(loginB ? [loginA, loginB] : [loginA]).catch(() => null);
  if (!r) {
    if (line !== undefined) throw new Error("Twitch is unavailable — can't price the line right now, try again");
    return 5000;
  }
  const v = (l: string) => r.body.data.find((s) => s.user_login === l)?.viewer_count ?? 0;
  const a = v(loginA);
  const b = loginB ? v(loginB) : 0;
  if (line === undefined && a + b === 0) return 5000;
  const m = fairProbability([{ t: now, a, b }], "peak_viewers", end, now, line === undefined ? {} : { line });
  return m ? clamp(m.p) : 5000;
}

/** Live model odds for a battle from its snapshots (null before the first reading). */
export async function modelFor(m: { id: string; metric: Metric; end_ts: Date; kind?: string; rule?: { threshold?: number; group_pda?: string; leg?: number; legs?: string[] } | null }) {
  if (m.kind === "group_leg" && m.rule?.group_pda) {
    const { rows } = await pool.query<{ id: string; leg: number; value: string; taken_at: Date }>(
      `SELECT m.id, (m.rule->>'leg')::int AS leg, s.value, s.taken_at FROM markets m JOIN snapshots s ON s.market_id = m.id
       WHERE m.kind = 'group_leg' AND m.rule->>'group_pda' = $1 AND s.side = 'a' AND s.taken_at <= $2 ORDER BY s.taken_at`,
      [m.rule.group_pda, new Date(m.end_ts.getTime() + END_GRACE_MS)]);
    const n = Math.max(m.rule.legs?.length ?? 0, ...rows.map((r) => r.leg + 1), (m.rule.leg ?? 0) + 1);
    const series = Array.from({ length: n }, (_, i) => rows.filter((r) => r.leg === i).map((r) => ({ t: r.taken_at.getTime(), v: Number(r.value) })));
    const ps = groupProbabilities(series, m.end_ts.getTime(), Date.now());
    const peak = (i: number) => Math.max(0, ...series[i].map((p) => p.v));
    const me = m.rule.leg ?? 0;
    const others = series.map((_, i) => i).filter((i) => i !== me);
    return { p: ps[me], lead: peak(me) - Math.max(0, ...others.map(peak)), expectedLead: 0, sigma: 0, tLeftSec: Math.max(0, (m.end_ts.getTime() - Date.now()) / 1000), points: rows.length };
  }
  const { rows } = await pool.query<{ side: "a" | "b"; value: string; taken_at: Date }>(
    "SELECT side, value, taken_at FROM snapshots WHERE market_id = $1 AND taken_at <= $2 ORDER BY taken_at",
    [m.id, new Date(m.end_ts.getTime() + END_GRACE_MS)]);
  const byT = new Map<number, ModelPoint>();
  for (const r of rows) {
    const t = r.taken_at.getTime();
    const p = byT.get(t) ?? { t, a: 0, b: 0 };
    if (r.side === "a") p.a = Number(r.value); else p.b = Number(r.value);
    byT.set(t, p);
  }
  if (m.metric === "goes_live") {
    const live = [...byT.values()].some((p) => p.a > 0 && p.a * 1000 <= m.end_ts.getTime());
    const tLeftSec = Math.max(0, (m.end_ts.getTime() - Date.now()) / 1000);
    return { p: goLiveProbability(tLeftSec, live), lead: live ? 1 : 0, expectedLead: 0, sigma: 0, tLeftSec, points: byT.size };
  }
  return fairProbability([...byT.values()], m.metric, m.end_ts.getTime(), Date.now(), { line: lineOf(m) });
}

/** Battle length limits (minutes) and liquidity bounds (mUSDC). pm-AMM needs >= 300 s on-chain. */
const MIN_MINUTES = 6;
const MAX_MINUTES = 30 * 24 * 60; // pm-AMM markets last at most 30 days
const LOGIN = /^[a-z0-9_]{3,25}$/;

export function validateBattle(o: { a?: unknown; b?: unknown; line?: unknown; metric?: unknown; minutes?: unknown; liquidity?: unknown }) {
  const a = String(o.a ?? "").toLowerCase().trim();
  const hasLine = o.line !== undefined && o.line !== null && o.line !== "";
  const b = hasLine || o.metric === "goes_live" ? null : String(o.b ?? "").toLowerCase().trim();
  if (hasLine && o.b) throw new Error("give either b (battle) or line (over/under), not both");
  if (!LOGIN.test(a) || (b !== null && !LOGIN.test(b))) throw new Error("a (and b for a battle) must be Twitch logins (3–25 chars: a-z, 0-9, _)");
  if (a === b) throw new Error("a and b must be different channels");
  const line = !hasLine ? undefined
    : typeof o.line === "number" ? o.line
    : typeof o.line === "string" && /^\d+$/.test(o.line) ? Number(o.line) : NaN;
  if (line !== undefined && (!Number.isInteger(line) || line < 1 || line > 10_000_000)) throw new Error("line must be a whole number 1–10,000,000");
  const metric = o.metric ?? "peak_viewers";
  if (metric !== "peak_viewers" && metric !== "follower_gain" && metric !== "goes_live") throw new Error("metric must be peak_viewers, follower_gain or goes_live");
  if (metric === "goes_live" && (o.b || hasLine)) throw new Error("goes_live takes one channel (a) and no line");
  const minutes = Number(o.minutes ?? 60);
  if (!Number.isFinite(minutes) || minutes < MIN_MINUTES || minutes > MAX_MINUTES) throw new Error(`minutes must be ${MIN_MINUTES}–${MAX_MINUTES}`);
  // House backing: 100 for head-to-heads (one 100 bet barely moves a 50/50); 30 for over/unders and go-live, which
  // drift far from fair once the readings come in (the pool only moves when someone bets) — less for the house to lose.
  const liquidity = Number(o.liquidity ?? (hasLine || metric === "goes_live" ? 30 : 100));
  if (!Number.isFinite(liquidity) || liquidity < 10 || liquidity > 2000) throw new Error("liquidity must be 10–2000 mUSDC");
  return { a, b, line, metric: metric as Metric, minutes, liquidity };
}

/** Battles are between established streamers. A tiny channel is almost always a wrong name (the 5 Dec batch had
 *  "kameto", 909 followers, instead of the streamer "kamet0") and makes a battle nobody follows. Env MIN_FOLLOWERS. */
const MIN_FOLLOWERS = Number(process.env.MIN_FOLLOWERS ?? 10_000);
async function requireEstablished(users: { id: string; login: string }[]) {
  const totals = await Promise.all(users.map((u) => getFollowerTotal(u.id).then((r) => r.body.total)));
  const small = users.map((u, i) => ({ login: u.login, n: totals[i] })).filter((x) => x.n < MIN_FOLLOWERS);
  if (small.length) {
    throw new Error(`too few followers (minimum ${MIN_FOLLOWERS.toLocaleString("en-US")}): ${small.map((x) => `${x.login} has ${x.n.toLocaleString("en-US")}`).join(", ")} — wrong channel name?`);
  }
}

/** Create a battle: look up both channels, open a pm-AMM market, store it. */
export type BattleInput = { a: string; b?: string | null; line?: number; metric: Metric; minutes: number; liquidity?: number };

/** Everything about a new battle that comes before the chain: the channels (checked on Twitch), Hypewar's opening odds,
 *  the title, the rule and the times. Shared by the house's battles (createBattle) and creators' (creatorBattles.ts). */
export async function prepareBattle(input: BattleInput) {
  const opts = validateBattle(input);
  const users = (await getUsers(opts.b ? [opts.a, opts.b] : [opts.a])).body.data;
  const find = (l: string) => users.find((u) => u.login === l.toLowerCase());
  const ua = find(opts.a);
  const ub = opts.b ? find(opts.b) : null;
  if (!ua || (opts.b && !ub)) throw new Error(`Twitch channel not found: ${!ua ? opts.a : opts.b}`);
  await requireEstablished(ub ? [ua, ub] : [ua]);
  const goLive = opts.metric === "goes_live";
  if (goLive) {
    const live = (await getStreams([ua.login])).body.data[0];
    if (live) throw new Error(`${ua.login} is live now — a go-live market needs an offline channel`);
  }
  const ou = opts.line !== undefined;
  const side = (u: typeof ua): SideInfo => ({ login: u.login, id: u.id, displayName: u.display_name, image: u.profile_image_url });
  if (ou && opts.metric === "peak_viewers") {
    // A peak line at or below the current audience is decided YES from the first reading — refuse it.
    const viewers = (await getStreams([ua.login])).body.data[0]?.viewer_count ?? 0;
    if (viewers >= opts.line!) throw new Error(`line ${opts.line} is already reached: ${ua.login} has ${viewers} viewers now — pick a higher line`);
  }

  const label = opts.metric === "peak_viewers" ? "peak" : opts.metric === "goes_live" ? "live" : "followers";
  const startPriceBps = goLive ? Math.round(Math.min(0.8, Math.max(0.2, goLiveProbability(Math.round(opts.minutes * 60), false))) * 10_000) : await seedPriceBps(opts.metric, ua.login, ub?.login ?? null, Math.round(opts.minutes * 60), opts.line);
  const battleSecs = Math.round(opts.minutes * 60);
  const start = new Date();
  const end = new Date(start.getTime() + battleSecs * 1000);
  // The pm-AMM market (trading) ends at 90% of the battle; the battle itself runs to `end`. Same start as the DB row, so
  // the on-chain end and tradingEndOf() agree (the SDK's createMarket took its own clock, seconds after `start`).
  const endTs = Math.floor(start.getTime() / 1000) + Math.max(300, Math.round(battleSecs * TRADING_SHARE));
  const title = ub ? `${ua.display_name} vs ${ub.display_name}` : goLive ? `${ua.display_name} goes live` : `${ua.display_name} over ${opts.line!.toLocaleString("en-US")} ${opts.metric === "peak_viewers" ? "peak viewers" : "followers gained"}`;
  const kind = goLive ? "go_live" : ou ? "over_under" : "live_battle";
  const rule = goLive ? { type: "go_live" } : ou ? { type: "threshold", threshold: opts.line, base: opts.metric === "peak_viewers" ? "peak" : "delta_abs" } : { type: opts.metric === "peak_viewers" ? "peak" : "delta_abs" };
  const name = (ub ? `HW ${ua.login} v ${ub.login} ${label}` : goLive ? `HW golive ${ua.login}` : `HW o${opts.line} ${ua.login} ${label}`).slice(0, 32);
  return { opts, kind, title, rule, name, startPriceBps, start, end, endTs, sideA: side(ua), sideB: ub ? side(ub) : null };
}
export type PreparedBattle = Awaited<ReturnType<typeof prepareBattle>>;

/** Save a prepared battle as a 'draft' with a fresh market id (nothing sent yet). `creator` for a creator's battle. */
export async function insertDraft(b: PreparedBattle, marketPda: (id: number | bigint) => string,
  creator?: { wallet: string; liquidity: number; openingP: number; suggestedP: number }, db: Pick<typeof pool, "query"> = pool) {
  const marketId = randomU48();
  const pda = marketPda(marketId);
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO markets (market_pda, kind, title, platform, metric, side_a, side_b, rule, start_ts, end_ts, affiliated, status,
       creator, creator_liquidity, opening_p, suggested_p)
     VALUES ($1, $2, $3, 'twitch', $4, $5, $6, $7, $8, $9, false, 'draft', $10, $11, $12, $13) RETURNING id`,
    [pda, b.kind, b.title, b.opts.metric, b.sideA, b.sideB, b.rule, b.start, b.end,
      creator?.wallet ?? null, creator?.liquidity ?? null, creator?.openingP ?? null, creator?.suggestedP ?? null],
  );
  return { id: rows[0].id, marketId, pda };
}

export async function createBattle(input: BattleInput) {
  const b = await prepareBattle(input);
  const { opts, kind, title, startPriceBps, end, endTs, name } = b;
  const { client } = await resolverClient();
  // Saved as a 'draft' BEFORE anything is sent (same as groups): if the send fails, times out after landing, or a
  // redeploy stops it half-way, the DB still knows the market and its PDA, and the worker opens or drops the draft
  // once the chain says whether it exists (reconcileDrafts) — the house's liquidity is never in a market nobody tracks.
  const draft = await insertDraft(b, (id) => client.marketPda(id).toBase58());
  const { marketId, pda } = draft;
  const rows = [{ id: draft.id }];
  const authority = client.walletPubkey();
  const ixs = async () => [
    ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY }),
    await client.ix.initializeMarket({ authority, marketId, endTs, initialPriceBps: startPriceBps, name }),
    await client.ix.depositLiquidity({ signer: authority, market: new PublicKey(pda), amount: Math.floor(opts.liquidity * 1e6) }),
  ];
  // A 429 while building the instructions (account reads, nothing sent) is retried. A send is never retried here: the
  // worker settles that from the chain, and a second send for the same market id could only fail anyway.
  let built: TransactionInstruction[] | undefined;
  for (let attempt = 0; !built; attempt++) {
    try { built = await ixs(); } catch (e) {
      if (attempt >= 3 || !/429/.test(String((e as Error).message))) {
        await pool.query("DELETE FROM markets WHERE id = $1 AND status = 'draft'", [rows[0].id]); // nothing was sent
        throw e;
      }
      await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
    }
  }
  try {
    await withTimeout(client.sendIxs(built), 90_000, "create market");
  } catch (e) {
    throw new Error(`market ${pda} may or may not exist on-chain (saved as draft ${rows[0].id}; the worker opens it if it landed) — check before creating it again: ${(e as Error).message}`);
  }
  await pool.query("UPDATE markets SET status = 'open' WHERE id = $1 AND status = 'draft'", [rows[0].id]);
  const id = rows[0].id;
  // The market is live now: a failed start snapshot must not look like a failed creation (a retry would open a
  // duplicate market and lock liquidity twice). The worker keeps snapshotting it every minute anyway.
  let warning: string | undefined;
  try {
    await snapshotMarket(id, { memo: "start" });
  } catch (e) {
    warning = `battle created, but the start snapshot failed (${(e as Error).message}) — the worker takes the next one`;
    console.warn(`[battles] ${id}: ${warning}`);
  }
  return { id, pda, title, end, kind, line: opts.line ?? null, ...(warning ? { warning } : {}) };
}

/**
 * "Who peaks highest": a pm-AMM group market, one binary leg per channel ("Will X hit the highest peak?").
 * pm-AMM opens every leg at 1/N (enforced on attach), so pick channels with similar audiences; the model price
 * shown next to each leg (groupProbabilities) is the time-aware fair value the crowd trades toward.
 */
export function validateGroup(o: { logins?: unknown; minutes?: unknown; liquidity?: unknown }) {
  const logins = Array.isArray(o.logins) ? o.logins.map((x) => String(x).toLowerCase().trim()) : [];
  if (logins.length < 3 || logins.length > 6 || new Set(logins).size !== logins.length || !logins.every((l) => LOGIN.test(l)))
    throw new Error("logins: 3–6 different Twitch logins");
  const minutes = Number(o.minutes);
  if (!Number.isFinite(minutes) || minutes < MIN_MINUTES || minutes > MAX_MINUTES) throw new Error(`minutes must be ${MIN_MINUTES}–${MAX_MINUTES}`);
  const liquidity = o.liquidity === undefined ? 15 : Number(o.liquidity);
  if (!Number.isFinite(liquidity) || liquidity < 5 || liquidity > 50) throw new Error("liquidity (per leg) must be 5–50 mUSDC");
  return { logins, minutes, liquidity };
}

export async function createGroup(input: { logins: string[]; minutes: number; liquidity: number }) {
  const o = validateGroup(input);
  const users = (await getUsers(o.logins)).body.data;
  const us = o.logins.map((l) => users.find((u) => u.login === l));
  const missing = o.logins.find((_, i) => !us[i]);
  if (missing) throw new Error(`Twitch channel not found: ${missing}`);
  await requireEstablished(us as { id: string; login: string }[]);
  const { client } = await resolverClient();
  const battleSecs = Math.round(o.minutes * 60);
  const start = new Date();
  const end = new Date(start.getTime() + battleSecs * 1000);
  const endTs = Math.floor(start.getTime() / 1000) + Math.max(300, Math.round(battleSecs * TRADING_SHARE));
  const groupId = randomU48();
  const group = client.groupPda(groupId);
  const legIds = us.map(() => randomU48());
  const legPdas = legIds.map((id) => client.marketPda(id));
  const names = us.map((u) => u!.display_name);
  // Same steps as the SDK's flows.createGroup, but every leg is saved as a 'draft' BEFORE anything is sent:
  // if a step fails half-way, the DB still knows the group and every leg PDA (for cancel + LP recovery),
  // instead of liquidity sitting in legs nobody tracks. Drafts are ignored by the worker and the lists.
  const ids: string[] = [];
  for (let i = 0; i < us.length; i++) {
    const u = us[i]!;
    const r = await pool.query<{ id: string }>(
      `INSERT INTO markets (market_pda, kind, title, platform, metric, side_a, side_b, rule, start_ts, end_ts, affiliated, status)
       VALUES ($1, 'group_leg', $2, 'twitch', 'peak_viewers', $3, NULL, $4, $5, $6, false, 'draft') RETURNING id`,
      [legPdas[i].toBase58(), `${u.display_name} peaks highest`, { login: u.login, id: u.id, displayName: u.display_name, image: u.profile_image_url },
        { type: "group", group_pda: group.toBase58(), group_id: groupId, leg: i, legs: o.logins, names }, start, end]);
    ids.push(r.rows[0].id);
  }
  const authority = client.walletPubkey();
  const budget = (units: number) => ComputeBudgetProgram.setComputeUnitLimit({ units });
  const step = async (what: string, ixs: () => Promise<TransactionInstruction[]>) => {
    try { await withTimeout(client.sendIxs(await ixs()), 90_000, what); } catch (e) {
      throw new Error(`group ${group.toBase58()} stopped at "${what}" (legs saved as draft: ${ids.join(", ")}): ${(e as Error).message}`);
    }
  };
  await step("create group", async () => [budget(CU.DEFAULT), await client.ix.initializeGroupMarket({ authority, groupId, endTs, name: `HW top peak ${us.length}`, legCount: us.length })]);
  for (let i = 0; i < us.length; i++) {
    await step(`leg ${i}`, async () => [
      budget(CU.HEAVY),
      await client.ix.initializeMarket({ authority, marketId: legIds[i], endTs, name: names[i].slice(0, 32), initialPriceBps: Math.floor(10_000 / us.length) }),
      await client.ix.depositLiquidity({ signer: authority, market: legPdas[i], amount: Math.floor(o.liquidity * 1e6) }),
      await client.ix.attachLegToGroup({ authority, group, market: legPdas[i], legIndex: i }),
    ]);
  }
  await pool.query("UPDATE markets SET status = 'open' WHERE id = ANY($1::bigint[]) AND status = 'draft'", [ids]);
  for (const id of ids) await snapshotMarket(id, { memo: "start" }).catch((e) => console.warn(`[battles] ${id}: start snapshot failed: ${(e as Error).message}`));
  return { groupPda: group.toBase58(), ids, end };
}

async function groupLegs(groupPda: string) {
  const { rows } = await pool.query<MarketRow>(
    "SELECT * FROM markets WHERE kind = 'group_leg' AND rule->>'group_pda' = $1 ORDER BY (rule->>'leg')::int", [groupPda]);
  return rows;
}

/** End of a group: end snapshot for every leg, then one decision for all legs (winner YES, others NO). */
async function proposeGroup(groupPda: string) {
  const legs = await groupLegs(groupPda);
  const open = legs.filter((l) => l.status === "open");
  if (!open.length) return;
  // Every leg's end reading at once: one after another, a leg read after several memos could fall past the grace.
  const ends = new Map<string, { hash: string; memoSig: string | null; takenAt: Date }>();
  const results = await Promise.allSettled(open.map((l) => snapshotMarket(l.id, { memo: "end" })));
  for (let i = 0; i < open.length; i++) {
    const r = results[i];
    if (r.status === "fulfilled") { ends.set(String(open[i].id), r.value); continue; }
    if (!endReadingLate(legs[0], Date.now())) throw r.reason; // retry next tick, still inside the window
    console.warn(`[battles] group leg ${open[i].id} end snapshot failed after grace: ${(r.reason as Error).message}`);
  }
  const { rows } = await pool.query<{ market_id: string; side: "a" | "b"; value: string; taken_at: Date }>(
    "SELECT market_id, side, value, taken_at FROM snapshots WHERE market_id = ANY($1::bigint[]) ORDER BY taken_at", [legs.map((l) => l.id)]);
  // The end readings count if taken on time (up to a minute past the window); a later one, or a leg without one → review.
  const endAt = Math.max(0, ...[...ends.values()].map((e) => e.takenAt.getTime()));
  const late = ends.size < open.length || endReadingLate(legs[0], endAt);
  const d = decideGroup(legs[0], legs.map((l) => rows.filter((r) => String(r.market_id) === String(l.id))), maxGapFor(legs[0]), endAt);
  const reason = late ? LATE_REASON : d.reason;
  const disputeUntil = new Date(Math.max(Date.now() + DISPUTE_MINUTES * 60_000, tradingEndOf(legs[0]) + 5_000));
  await inTx(async (db) => {
    for (let i = 0; i < legs.length; i++) {
      await db.query(
        `INSERT INTO resolutions (market_id, value_a_start, value_a_end, value_b_start, value_b_end, outcome, evidence_sha256, memo_sig, dispute_until, override_reason)
         VALUES ($1,$2,$3,NULL,NULL,$4,$5,$6,$7,$8) ON CONFLICT (market_id) DO NOTHING`,
        [legs[i].id, null, d.peaks[i], d.winner === i ? "yes" : "no", ends.get(String(legs[i].id))?.hash ?? "unavailable", ends.get(String(legs[i].id))?.memoSig ?? null, disputeUntil, reason]);
      await db.query("UPDATE markets SET status = $2 WHERE id = $1 AND status = 'open'", [legs[i].id, reason ? "review" : "proposed"]);
    }
  });
  console.log(`[battles] group ${groupPda} ${reason ? `needs review (${reason}): POST /groups/${groupPda}/winner {"leg":n}` : `proposed leg ${d.winner}`} peaks=${d.peaks.join(",")}`);
}

/** Resolve the group on pm-AMM (header + every leg) — idempotent: finishes a half-done resolve, or records it. */
async function resolveGroupOnChain(groupPda: string) {
  const legs = await groupLegs(groupPda);
  const { rows: res } = await pool.query<{ market_id: string; outcome: string }>("SELECT market_id, outcome FROM resolutions WHERE market_id = ANY($1::bigint[])", [legs.map((l) => l.id)]);
  const winners = legs.flatMap((l, i) => (res.find((r) => String(r.market_id) === String(l.id))?.outcome === "yes" ? [i] : []));
  if (winners.length !== 1) { console.warn(`[battles] group ${groupPda}: ${winners.length} legs marked as winner — needs POST /groups/${groupPda}/winner`); return; }
  const { client } = await resolverClient();
  const group = new PublicKey(groupPda);
  const pdas = legs.map((l) => new PublicKey(l.market_pda));
  const onchain = await withTimeout(client.fetchGroup(group), 20_000, "fetch group");
  let winning = winners[0];
  if (!onchain?.resolved) {
    await withTimeout(client.flows.resolveGroup({ group, legMarkets: pdas, winningLeg: winning }), 120_000, "resolve group");
  } else {
    winning = onchain.winningLeg;
    if (winning >= legs.length) { console.warn(`[battles] group ${groupPda} was cancelled on-chain (no winning leg) — needs manual handling`); return; }
    // Header landed earlier but a leg chunk may not have: resolve the stragglers.
    for (let i = 0; i < pdas.length; i++) {
      const mk = await withTimeout(client.fetchMarket(pdas[i]), 20_000, "fetch leg");
      if (mk && !mk.resolved) await withTimeout(client.sendIxs([await client.ix.resolveGroupLeg({ group, market: pdas[i], legIndex: i })]), 60_000, "resolve leg");
    }
  }
  for (let i = 0; i < legs.length; i++) {
    const sig = await findResolveSig(pdas[i], tradingEndOf(legs[i]) - 120_000).catch(() => null);
    await pool.query(
      `UPDATE resolutions SET outcome = $2, resolve_sig = COALESCE($3, resolve_sig), finalized_at = now(),
         override_reason = CASE WHEN outcome <> $2 THEN COALESCE(override_reason, 'on-chain result differs from proposal') ELSE override_reason END
       WHERE market_id = $1`, [legs[i].id, i === winning ? "yes" : "no", sig]);
    await pool.query("UPDATE markets SET status = 'resolved' WHERE id = $1", [legs[i].id]);
  }
  console.log(`[battles] group ${groupPda} resolved on-chain: leg ${winning} (${legs[winning]?.side_a.login})`);
}

/** Admin: pick the winning leg of a group in review (tie / gap), or override during the dispute window. */
export async function setGroupWinner(groupPda: string, leg: number, reason: string) {
  await inTx(async (db) => {
    await db.query("SET LOCAL lock_timeout = '15s'");
    await db.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
    const { rows } = await db.query<{ id: string; leg: number; status: string }>(
      "SELECT id, (rule->>'leg')::int AS leg, status FROM markets WHERE kind = 'group_leg' AND rule->>'group_pda' = $1", [groupPda]);
    if (!rows.length) throw new Error("group not found");
    if (!rows.some((r) => r.leg === leg)) throw new Error("leg out of range");
    if (!rows.every((r) => r.status === "review" || r.status === "proposed")) throw new Error("group is not awaiting a result");
    for (const r of rows) {
      await db.query("UPDATE resolutions SET outcome = $2, override_reason = $3, dispute_until = now() WHERE market_id = $1 AND finalized_at IS NULL",
        [r.id, r.leg === leg ? "yes" : "no", reason]);
      await db.query("UPDATE markets SET status = 'proposed' WHERE id = $1", [r.id]);
    }
  });
}

/** Read both sides' metric from Helix, save raw evidence, insert snapshot rows. */
type Streams = { body: { data: TwitchStream[] }; raw: string; url: string };
export async function snapshotMarket(marketId: string, opts: {
  memo?: "start" | "end"; endIf?: (values: { a: number; b?: number }) => boolean; onDecided?: () => Promise<void>; streams?: Streams;
  /** The end reading's claim, taken by the caller (endReading): no end memo once it is lost. */
  heldClaim?: DecisionClaim;
} = {}) {
  const { rows } = await pool.query<MarketRow>("SELECT * FROM markets WHERE id = $1", [marketId]);
  const m = rows[0];
  if (!m) throw new Error(`market ${marketId} not found`);
  // A reading that could decide the market early only while it is still open (the line watcher and the tick can both
  // reach it; the second must not post another end memo — claimDecision below makes that atomic).
  if (opts.endIf && m.status !== "open") throw new Error(`market ${marketId} is no longer open`);
  // Live streams already read by the line watcher (one Helix call for many markets): this market's entries only.
  const streamsFor = async (ids: string[]): Promise<Streams> => {
    if (!opts.streams) return getStreamsById(ids);
    const data = opts.streams.body.data.filter((x) => ids.includes(x.user_id));
    return { body: { data }, raw: JSON.stringify({ data }), url: opts.streams.url };
  };
  const t = new Date();

  let values: { a: number; b?: number };
  const sb = m.side_b;
  let raw: string;
  let source: string;
  if (m.metric === "goes_live") {
    // Value = the live stream's start time (unix s), 0 when offline — settles on Twitch's own started_at.
    const r = await streamsFor([m.side_a.id]);
    const s = r.body.data.find((x) => x.user_id === m.side_a.id);
    values = { a: s ? Math.floor(new Date(s.started_at).getTime() / 1000) : 0 };
    raw = r.raw;
    source = r.url;
  } else if (m.metric === "peak_viewers") {
    // By channel id (stored at creation), so a streamer renaming mid-battle still reads; offline = 0.
    const r = await streamsFor(sb ? [m.side_a.id, sb.id] : [m.side_a.id]);
    const v = (id: string) => r.body.data.find((s) => s.user_id === id)?.viewer_count ?? 0;
    values = sb ? { a: v(m.side_a.id), b: v(sb.id) } : { a: v(m.side_a.id) };
    raw = r.raw;
    source = r.url;
  } else {
    const [ra, rb] = await Promise.all([getFollowerTotal(m.side_a.id), sb ? getFollowerTotal(sb.id) : null]);
    values = rb ? { a: ra.body.total, b: rb.body.total } : { a: ra.body.total };
    raw = JSON.stringify(rb ? { a: JSON.parse(ra.raw), b: JSON.parse(rb.raw) } : { a: JSON.parse(ra.raw) });
    source = rb ? `${ra.url} | ${rb.url}` : ra.url;
  }
  const line = lineOf(m);
  const doc = JSON.stringify({ market: m.market_pda, metric: m.metric, ...(line !== undefined ? { line } : {}), takenAt: t.toISOString(), source, values, response: JSON.parse(raw) });
  const hash = sha256(doc);
  const decidedEarly = !opts.memo && Boolean(opts.endIf?.(values));
  const memo = opts.memo ?? (decidedEarly ? "end" : undefined);
  // Decided early: claim the market first (see decisionClaim.ts), so only one of the line watcher and the tick, on
  // any instance, pulls the liquidity, posts the end memo and proposes. Released if anything below fails (the next
  // reading retries); on success the caller releases it once the result is proposed.
  const claim = decidedEarly ? await claimDecision(m.id) : null;
  if (claim === "closed") throw new AlreadyDeciding(m.id);
  if (claim === "busy") {
    // Another runner is deciding it right now. This reading is still a plain reading of an open market: record it
    // (no memo, no liquidity pull), so the battle's data has no gap if that runner is slow.
    console.warn(`[battles] ${m.id} decision claimed by another runner — recording this reading without deciding`);
    return recordSnapshot(m, {}, { t, values, doc, hash, memo: undefined, decidedEarly: false, line, claim: null });
  }
  try {
    return await recordSnapshot(m, opts, { t, values, doc, hash, memo, decidedEarly, line, claim });
  } catch (e) {
    await claim?.release();
    throw e;
  }
}

/** The market is no longer open by the time its deciding reading could be claimed: nothing to decide. */
class AlreadyDeciding extends Error {
  constructor(id: string) { super(`market ${id} is no longer open`); }
}

/** An early decision: the deciding reading (claimed, see snapshotMarket), then the proposed result. The claim is
 *  released afterwards either way (a failed proposal is retried by the next reading). Null when the market closed. */
async function decideEarly(m: MarketRow, opts: Parameters<typeof snapshotMarket>[1]) {
  let snap: Awaited<ReturnType<typeof snapshotMarket>>;
  try {
    snap = await snapshotMarket(m.id, opts);
  } catch (e) {
    if (e instanceof AlreadyDeciding) return null;
    throw e;
  }
  try {
    if (snap.memo === "end") {
      if (snap.claim?.lost()) throw new Error(`market ${m.id}: decision claim lost before proposing (the next reading retries)`);
      await propose(m, snap, false);
    }
  } finally {
    await snap.claim?.release();
  }
  return snap;
}

async function recordSnapshot(
  m: MarketRow, opts: { onDecided?: () => Promise<void>; heldClaim?: DecisionClaim },
  r: { t: Date; values: { a: number; b?: number }; doc: string; hash: string; memo: "start" | "end" | undefined; decidedEarly: boolean; line: number | undefined; claim?: DecisionClaim | null },
) {
  const { t, values, doc, hash, memo, decidedEarly, line } = r;
  // A reading anchored on Solana keeps a file of its own; the rest go into the battle's file for the day.
  const rawPath = await saveEvidence(m.id, t, doc, Boolean(memo));

  let memoSig: string | null = null;
  // Decided early: take the house's liquidity out BEFORE the result goes public in the memo — someone watching our
  // wallet could otherwise buy the known winner at the old price. A failed pull is retried at the end of the tick.
  let lpPulled = false;
  if (decidedEarly && opts.onDecided) {
    lpPulled = await opts.onDecided().then(() => true, (e) => { console.warn(`[battles] ${m.id} liquidity pull failed: ${(e as Error).message}`); return false; });
  }
  // The claim's connection dropped during the pull: another runner may hold the market now. No end memo from here.
  if ((r.claim ?? opts.heldClaim)?.lost()) throw new Error(`market ${m.id}: decision claim lost before the end memo`);
  if (memo) {
    // b= for battles, line= for over/unders, neither for go-live and group legs.
    const other = values.b !== undefined ? `:b=${values.b}` : line !== undefined ? `:line=${line}` : "";
    memoSig = await postMemo(`hypewar:${memo}:${m.market_pda}:a=${values.a}${other}:sha256=${hash}`).catch((e) => {
      console.warn(`[battles] memo failed for ${m.id}: ${(e as Error).message}`);
      return null;
    });
  }
  if (values.b !== undefined) {
    await pool.query(
      "INSERT INTO snapshots (market_id, side, value, taken_at, raw_path, sha256, memo_sig) VALUES ($1,'a',$2,$4,$5,$6,$7), ($1,'b',$3,$4,$5,$6,$7)",
      [m.id, values.a, values.b, t, rawPath, hash, memoSig]);
  } else {
    await pool.query(
      "INSERT INTO snapshots (market_id, side, value, taken_at, raw_path, sha256, memo_sig) VALUES ($1,'a',$2,$3,$4,$5,$6)",
      [m.id, values.a, t, rawPath, hash, memoSig]);
  }
  return { values, hash, memoSig, memo, takenAt: t, lpPulled, claim: r.claim ?? null };
}


const MAX_GAP_MS = Number(process.env.MAX_GAP_MINUTES ?? 10) * 60_000;

/**
 * How often a battle is read. Short battles every tick (1 min); multi-day ones less often so 100 markets stay
 * within Twitch limits and the evidence volume stays small: peak viewers every 5 min, follower totals every 15.
 */
function snapshotEveryMs(m: { metric: string; start_ts: Date; end_ts: Date }): number {
  const len = m.end_ts.getTime() - m.start_ts.getTime();
  if (len <= 2 * 86_400_000) return 60_000;
  return m.metric === "follower_gain" ? 15 * 60_000 : 5 * 60_000; // go-live: 5 min so a short stream is seen
}
/** A reading gap longer than this sends the battle to review: 3 missed readings, at least MAX_GAP_MINUTES. */
const maxGapFor = (m: { metric: string; start_ts: Date; end_ts: Date }) => Math.max(MAX_GAP_MS, 3 * snapshotEveryMs(m));
/** Outcome from stored snapshots inside the window: peak = max per side, follower_gain = last - first.
 *  `endReadingAt`: the on-time end reading, counted even if it landed just past the window. */
async function computeOutcome(m: MarketRow, endReadingAt?: Date) {
  const cutoff = Math.max(m.end_ts.getTime() + END_GRACE_MS, endReadingAt?.getTime() ?? 0);
  const { rows } = await pool.query<{ side: "a" | "b"; value: string; taken_at: Date }>(
    "SELECT side, value, taken_at FROM snapshots WHERE market_id = $1 AND taken_at <= $2 ORDER BY taken_at", [m.id, new Date(cutoff)]);
  return decideOutcome(m, rows, maxGapFor(m), endReadingAt?.getTime());
}

/** Peak over/under is decided the moment the peak passes the line (YES can't lose any more). */
const crossesLine = (m: MarketRow) => {
  if (m.kind === "go_live") return (v: { a: number }) => v.a > 0 && v.a * 1000 <= m.end_ts.getTime(); // went live: decided
  const line = lineOf(m);
  return line !== undefined && m.metric === "peak_viewers" ? (v: { a: number }) => v.a > line : undefined;
};

/** Record the outcome and move to 'proposed' (dispute window) or 'review' (admin decides) atomically. */
const LATE_REASON = "end reading taken late (the API was down or slow at end time)";

async function propose(m: MarketRow, end: { hash: string; memoSig: string | null; takenAt?: Date; lpPulled?: boolean }, late: boolean) {
  // A late end reading (the API was down) is not counted: it could include viewers or followers after the end → review.
  const o = await computeOutcome(m, late ? undefined : end.takenAt);
  const reason = late ? LATE_REASON
    : !o.flagged ? null
    : o.a === null || o.b === null ? "missing data"
    : "liveBeforeOpen" in o && o.liveBeforeOpen ? "the stream started before the market opened"
    : o.gappy ? `data gap of ${o.gapMin} min in the readings (the peak may have been missed)`
    : "tie";
  // pm-AMM can only resolve after the market's on-chain end, so the window never ends before it.
  const disputeUntil = new Date(Math.max(Date.now() + DISPUTE_MINUTES * 60_000, tradingEndOf(m) + 5_000));
  await inTx(async (db) => {
    await db.query(
      `INSERT INTO resolutions (market_id, value_a_start, value_a_end, value_b_start, value_b_end, outcome, evidence_sha256, memo_sig, dispute_until, override_reason, lp_pulled_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (market_id) DO NOTHING`,
      [m.id, o.first("a"), o.last("a"), o.first("b"), o.last("b"), o.outcome, end.hash, end.memoSig, disputeUntil, reason, end.lpPulled ? new Date() : null],
    );
    await db.query("UPDATE markets SET status = $2 WHERE id = $1 AND status = 'open'", [m.id, reason ? "review" : "proposed"]);
  });
  console.log(`[battles] ${m.id} ${reason ? `needs review (${reason})` : `proposed ${o.outcome}`} (a=${o.a}, b=${o.b})`);
}

/** The transaction that resolved a market: the first one whose logs show a resolve instruction (whoever signed
 *  it — resolve_group_leg can be cranked by anyone). Transactions before `notBeforeMs` (≈ the on-chain end; a
 *  resolve can't come earlier) aren't read. Read at "confirmed" so a resolve from seconds ago is visible. */
async function findResolveSig(pda: PublicKey, notBeforeMs = 0): Promise<string | null> {
  const sigs = await withTimeout(connection.getSignaturesForAddress(pda, { limit: 1000 }, "confirmed"), 20_000, "signatures");
  const candidates = sigs.filter((x) => !x.err && (x.blockTime == null || x.blockTime * 1000 >= notBeforeMs)).reverse(); // oldest first
  for (const s of candidates) {
    const tx = await withTimeout(connection.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" }), 20_000, "transaction");
    if (isPmAmmResolve(tx?.meta?.logMessages, config.pmAmmProgramId.toBase58())) return s.signature;
  }
  return null;
}

/** Resolve on pm-AMM — idempotent: if the market is already resolved on-chain, just record it. */
async function resolveOnChain(m: MarketRow, outcome: "yes" | "no") {
  const { client } = await resolverClient();
  const pda = new PublicKey(m.market_pda);
  // Timeouts keep one slow RPC from stalling the other markets; a resolve that lands late is picked up by
  // the on-chain re-check on the next tick (idempotent).
  const onchain = await withTimeout(client.fetchMarket(pda), 20_000, "fetch market");
  let sig: string | null = null;
  if (onchain?.resolved) {
    const side = onchain.winningSide === 1 ? "yes" : "no";
    if (side !== outcome) {
      console.warn(`[battles] ${m.id} already resolved ${side} on-chain but DB said ${outcome} — recording the on-chain result`);
      await pool.query("UPDATE resolutions SET outcome = $2, override_reason = COALESCE(override_reason, 'on-chain result differs from proposal') WHERE market_id = $1", [m.id, side]);
    }
    // e.g. our own resolve timed out but landed: recover its signature (newest resolver tx on the market)
    // so the battle page and /stats can link it.
    sig = await findResolveSig(pda, tradingEndOf(m) - 120_000).catch(() => null);
  } else {
    sig = await withTimeout(client.send.resolveMarket(pda, outcome), 60_000, "resolve");
  }
  await pool.query("UPDATE resolutions SET resolve_sig = COALESCE($2, resolve_sig), finalized_at = now() WHERE market_id = $1", [m.id, sig]);
  await pool.query("UPDATE markets SET status = 'resolved' WHERE id = $1", [m.id]);
  console.log(`[battles] ${m.id} resolved on-chain${sig ? `: ${sig}` : " (was already resolved)"}`);
}

/** Admin decision for a battle in 'review' (or override during the dispute window). */
export async function setOutcome(marketId: string, outcome: "yes" | "no", reason: string) {
  if (!/^\d+$/.test(marketId)) throw new Error("invalid battle id");
  await inTx(async (db) => {
    await db.query("SET LOCAL lock_timeout = '15s'");
    // Same key as the worker's lock: waits for a running tick, so it can't race resolveOnChain.
    await db.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
    const r = await db.query(
      `UPDATE resolutions r SET outcome = $2, override_reason = $3, dispute_until = now()
       FROM markets m WHERE m.id = r.market_id AND r.market_id = $1 AND r.finalized_at IS NULL AND m.status IN ('review','proposed') AND m.kind <> 'group_leg'`,
      [marketId, outcome, reason]);
    if (!r.rowCount) throw new Error("battle is not awaiting a result (not in review/dispute, already settled, or a group leg — use POST /groups/:pda/winner)");
    await db.query("UPDATE markets SET status = 'proposed' WHERE id = $1", [marketId]);
  });
}

/**
 * Settled market → pull the LP's money back to the resolver wallet: claimLpResiduals (mints the LP's share of
 * the pool) then claimWinnings (redeems the winning side for mUSDC). pm-AMM refuses withdrawLiquidity after
 * resolution, so this is the post-settlement path. Done once per market; amounts are read from chain by /stats.
 */
async function recoverLp(m: MarketRow) {
  const { client } = await resolverClient();
  const pda = new PublicKey(m.market_pda);
  const sigs: string[] = [];
  let nothing = 0;
  const steps: [string, () => Promise<string>][] = [
    ["residuals", () => client.send.claimLpResiduals(pda)],
    ["winnings", () => client.send.claimWinnings(pda)],
  ];
  for (const [what, call] of steps) {
    try {
      sigs.push(await withTimeout(call(), 60_000, `claim ${what}`));
    } catch (e) {
      const msg = String((e as Error).message);
      // A program refusal means there is nothing to claim on that step; anything else (RPC, timeout) retries next tick.
      if (!isNothingToClaim(msg)) throw e;
      nothing++;
    }
  }
  await pool.query("UPDATE resolutions SET lp_recovered_at = now() WHERE market_id = $1", [m.id]);
  console.log(`[battles] ${m.id} LP recovery: ${sigs.length ? sigs.join(", ") : "nothing left to claim"}${nothing ? ` (${nothing} step(s) had nothing)` : ""}`);
}

/** Decided early: withdraw the house's liquidity right away, while on-chain trading is still open (after it, nobody
 *  can trade and settlement recovers the money as usual). */
async function pullNow(m: MarketRow) {
  if (tradingEndOf(m) <= Date.now() + 5_000) return;
  await withdrawAllLp(new PublicKey(m.market_pda));
}

/** A battle's end: the end reading (anchored on Solana), then the proposed result. A reading that fails inside the
 *  window is retried next tick; past it, the battle goes to review. */
async function endReading(m: MarketRow) {
  // Same claim as an early decision: a line crossed (or a stream started) right at the end must not get two end memos.
  const claim = await claimDecision(m.id);
  if (claim === "closed") return; // decided meanwhile
  if (claim === "busy") {
    // Held by a live runner (a dead one's lock is freed by Postgres), normally a decision that started just before
    // the end. Loud, because if it is stuck this battle's end reading is not being taken; retried next pass.
    console.error(`[battles] ${m.id} END READING SKIPPED: its decision is claimed by another runner (since ${await decidingSince(m.id)}) — retrying next pass`);
    return;
  }
  try {
    let end: { hash: string; memoSig: string | null; takenAt?: Date };
    try {
      end = await snapshotMarket(m.id, { memo: "end", heldClaim: claim });
    } catch (e) {
      if (!endReadingLate(m, Date.now())) throw e; // retry next tick while still inside the window
      console.warn(`[battles] ${m.id} end snapshot failed after grace: ${(e as Error).message} — sending to review`);
      end = { hash: "unavailable", memoSig: null };
    }
    if (claim.lost()) throw new Error(`market ${m.id}: decision claim lost before proposing (retried next pass)`);
    // Late = the reading was TAKEN too long after the end (not just that this tick started late).
    await propose(m, end, !end.takenAt || endReadingLate(m, end.takenAt.getTime()));
  } finally {
    await claim.release();
  }
}

async function decidingSince(id: string): Promise<string> {
  const { rows } = await pool.query<{ deciding_at: Date | null }>("SELECT deciding_at FROM markets WHERE id = $1", [id]).catch(() => ({ rows: [] }));
  return rows[0]?.deciding_at?.toISOString() ?? "unknown";
}

const END_READINGS_AT_ONCE = 5;
const END_CHECK_EVERY_MS = 10_000;

/**
 * End readings of every battle (and group) that has ended, side by side, at most END_READINGS_AT_ONCE at a time.
 * One after another, each waiting for the previous memo (up to 20 s), the last of many battles ending together
 * (15 within 3 minutes on 12 Dec) could land past the window and go to review. Called at the start of each tick and
 * again between slow on-chain steps, so a battle that ends while the tick is busy resolving or claiming isn't kept
 * waiting. `handled` holds the battle ids and "g:<pda>" group keys already dealt with in this tick.
 */
async function takeDueEndReadings(handled: Set<string>) {
  const { rows } = await pool.query<MarketRow>(
    "SELECT * FROM markets WHERE status = 'open' AND market_pda IS NOT NULL AND end_ts <= $1 ORDER BY end_ts", [new Date()]);
  const jobs: { key: string; run: () => Promise<void> }[] = [];
  for (const m of rows) {
    const key = m.kind === "group_leg" ? `g:${m.rule.group_pda}` : String(m.id);
    if (handled.has(key)) continue;
    // Go-live keeps reading through its grace period (the main loop does that): a stream that started just before
    // the deadline may not be on Helix yet.
    if (m.kind === "go_live" && Date.now() < m.end_ts.getTime() + END_GRACE_MS) continue;
    handled.add(key);
    jobs.push({ key, run: m.kind === "group_leg" ? () => proposeGroup(m.rule.group_pda!) : () => endReading(m) });
  }
  await runLimited(jobs.map((j) => j.run), END_READINGS_AT_ONCE, (e, i) =>
    console.warn(`[battles] end of ${jobs[i].key.startsWith("g:") ? `group ${jobs[i].key.slice(2)}` : jobs[i].key} failed: ${(e as Error).message}`));
}

/**
 * Battles saved as a draft whose creation didn't finish (send failed or timed out, or a redeploy stopped it): once the
 * transaction can no longer be pending, the chain decides. Market there → open it (the worker reads, settles and
 * recovers its liquidity as usual; a late first reading sends it to review). Not there 15 minutes on → drop the draft
 * (nothing was created). Group legs are left alone: their drafts are kept for manual cancel + recovery.
 */
/** A creator's draft whose transaction never landed: its blockhash expired after ~1–2 min, so it can't land any more. */
const CREATOR_DRAFT_MS = 4 * 60_000;
async function reconcileDrafts() {
  const { rows } = await pool.query<MarketRow & { created_at: Date }>(
    `SELECT * FROM markets WHERE status = 'draft' AND kind <> 'group_leg' AND market_pda IS NOT NULL
     AND created_at < now() - interval '3 minutes' ORDER BY created_at LIMIT 5`);
  if (!rows.length) return;
  const { client } = await resolverClient();
  for (const m of rows) {
    try {
      const onchain = await withTimeout(client.fetchMarket(new PublicKey(m.market_pda)), 20_000, "fetch market");
      if (onchain && !marketIsHouses(onchain, client.walletPubkey(), config.collateralMint)) {
        // Someone else created a market at this draft's address (see marketIsHouses): never open or settle it.
        await pool.query("DELETE FROM markets WHERE id = $1 AND status = 'draft'", [m.id]);
        console.warn(`[battles] ${m.id}: the market at ${m.market_pda} isn't the house's — dropped`);
      } else if (onchain) {
        await pool.query("UPDATE markets SET status = 'open' WHERE id = $1 AND status = 'draft'", [m.id]);
        console.log(`[battles] ${m.id}: draft found on-chain (${m.market_pda}) — opened`);
      } else if (Date.now() - m.created_at.getTime() > ((m as { creator?: string | null }).creator ? CREATOR_DRAFT_MS : 15 * 60_000)) {
        await pool.query("DELETE FROM markets WHERE id = $1 AND status = 'draft'", [m.id]);
        console.log(`[battles] ${m.id}: draft never created on-chain — dropped`);
      }
    } catch (e) {
      console.warn(`[battles] draft check failed for ${m.id}: ${(e as Error).message}`);
    }
  }
}

/** The connection holding the worker's session lock broke: Postgres has dropped the lock, so another instance may
 *  start a tick. The running one stops at its next step instead of working alongside it. */
class LockLost extends Error {
  constructor(what: string) { super(`${what} lock connection lost — stopping until the next run`); }
}

/** One tick of the worker: snapshot open markets, propose at end, resolve after the dispute window.
 *  `lockLost`: true once the lock's connection broke — checked between steps (endsDue runs before each one). */
async function tick(lockLost: () => boolean = () => false) {
  const now = new Date();
  const handled = new Set<string>();
  let lastEndCheck = 0;
  const endsDue = async () => {
    if (lockLost()) throw new LockLost("tick");
    if (Date.now() - lastEndCheck < END_CHECK_EVERY_MS) return;
    lastEndCheck = Date.now();
    await takeDueEndReadings(handled).catch((e) => console.warn(`[battles] end readings check failed: ${(e as Error).message}`));
  };
  await endsDue();
  await reconcileDrafts().catch((e) => console.warn(`[battles] draft check failed: ${(e as Error).message}`));
  const { rows: all } = await pool.query<MarketRow>("SELECT * FROM markets WHERE status IN ('open','proposed','review') AND market_pda IS NOT NULL ORDER BY end_ts");
  // Battles that just ended first (any the end-reading pass above skipped, e.g. go-live still in its grace period),
  // while resolves and claims of older battles (slow on-chain calls) can wait for the end of the tick.
  const ended = (m: MarketRow) => m.status === "open" && now >= m.end_ts;
  const rows = [...all.filter(ended), ...all.filter((m) => !ended(m))];
  const { rows: lastRows } = await pool.query<{ market_id: string; last: Date }>(
    "SELECT market_id, max(taken_at) AS last FROM snapshots WHERE market_id = ANY($1::bigint[]) GROUP BY market_id", [rows.map((r) => r.id)]);
  const lastSnap = new Map(lastRows.map((r) => [String(r.market_id), r.last.getTime()]));
  const groupsDone = new Set<string>(); // one decision / resolve per group per tick
  for (const m of rows) {
    await endsDue(); // a battle that ended while this tick was busy gets its end reading now, not after the tick
    const g = m.kind === "group_leg" ? m.rule.group_pda : undefined;
    if (handled.has(g ? `g:${g}` : String(m.id))) continue; // its end was dealt with in this tick
    if (g && m.status !== "open" || g && now >= m.end_ts) {
      if (groupsDone.has(g!)) continue;
      groupsDone.add(g!);
      try {
        if (m.status === "review") { console.warn(`[battles] group ${g} needs an admin decision: POST /groups/${g}/winner {"leg":n}`); continue; }
        if (m.status === "open") await proposeGroup(g!);
        // pm-AMM refuses a resolve before the on-chain end (an early admin decision can get here sooner): wait quietly.
        else if (m.status === "proposed" && now.getTime() >= tradingEndOf(m) + 5_000) {
          const { rows: rr } = await pool.query<{ dispute_until: Date }>("SELECT dispute_until FROM resolutions WHERE market_id = $1", [m.id]);
          if (rr[0] && now >= rr[0].dispute_until) await resolveGroupOnChain(g!);
        }
      } catch (e) {
        console.warn(`[battles] group tick failed for ${g}: ${(e as Error).message}`);
      }
      continue;
    }
    if (m.status === "review") {
      console.warn(`[battles] battle ${m.id} needs an admin decision: POST /battles/${m.id}/outcome {"outcome":"yes"|"no"}`);
      continue;
    }
    try {
      if (m.status === "open" && now < m.end_ts) {
        if (now.getTime() - (lastSnap.get(String(m.id)) ?? 0) < snapshotEveryMs(m) - 5_000) continue; // not due yet
        const snap = await decideEarly(m, { endIf: crossesLine(m), onDecided: () => pullNow(m) });
        if (snap?.memo === "end") console.log(`[battles] ${m.id} crossed the line (${snap.values.a}) — decided early${snap.lpPulled ? ", liquidity pulled first" : ""}`);
      } else if (m.status === "open" && m.kind === "go_live" && now.getTime() < m.end_ts.getTime() + END_GRACE_MS) {
        // Keep reading until the grace period ends: a stream that started just before the deadline may not be
        // on Helix yet. Its started_at (≤ deadline) still decides YES the moment it shows up.
        if (now.getTime() - (lastSnap.get(String(m.id)) ?? 0) < 55_000) continue;
        await decideEarly(m, { endIf: crossesLine(m), onDecided: () => pullNow(m) });
      } else if (m.status === "open") {
        handled.add(String(m.id)); // ended, but not picked up by the end-reading pass (normally it is)
        await endReading(m);
      } else if (m.status === "proposed") {
        // pm-AMM refuses a resolve before the on-chain end (an early admin decision can get here sooner): wait quietly.
        if (now.getTime() < tradingEndOf(m) + 5_000) continue;
        const { rows: rr } = await pool.query<{ outcome: "yes" | "no"; dispute_until: Date }>("SELECT outcome, dispute_until FROM resolutions WHERE market_id = $1", [m.id]);
        const r = rr[0];
        if (!r || now < r.dispute_until) continue;
        await resolveOnChain(m, r.outcome);
      }
    } catch (e) {
      console.warn(`[battles] tick failed for ${m.id}: ${(e as Error).message}`);
    }
  }
  // Resolved markets whose resolve signature wasn't visible yet when they were recorded (group legs, or a market
  // whose own resolve timed out but landed), a few per tick. Only for a day after settlement, so a market whose
  // resolve can't be found doesn't cost RPC reads every tick forever.
  const { rows: noSig } = await pool.query<{ id: string; market_pda: string; start_ts: Date; end_ts: Date }>(
    `SELECT m.id, m.market_pda, m.start_ts, m.end_ts FROM markets m JOIN resolutions r ON r.market_id = m.id
     WHERE m.status = 'resolved' AND r.resolve_sig IS NULL AND r.finalized_at > now() - interval '1 day'
     ORDER BY m.end_ts DESC LIMIT 3`);
  for (const m of noSig) {
    await endsDue();
    const sig = await findResolveSig(new PublicKey(m.market_pda), tradingEndOf(m) - 120_000).catch(() => null);
    if (sig) await pool.query("UPDATE resolutions SET resolve_sig = $2 WHERE market_id = $1 AND resolve_sig IS NULL", [m.id, sig]);
  }
  // Decided before the on-chain trading end but the pull at decision time failed (or an admin decided it): take the
  // house's liquidity out now (retried every tick). Random order: a market that keeps failing can't hold a slot forever.
  const { rows: decided } = await pool.query<MarketRow>(
    `SELECT m.* FROM markets m JOIN resolutions r ON r.market_id = m.id
     WHERE m.status IN ('proposed','review') AND r.lp_pulled_at IS NULL AND m.market_pda IS NOT NULL AND m.end_ts > now() ORDER BY random()`);
  for (const m of decided.filter((d) => needsLpPull(d, Date.now())).slice(0, 10)) {
    await endsDue();
    try {
      const sig = await withdrawAllLp(new PublicKey(m.market_pda!));
      await pool.query("UPDATE resolutions SET lp_pulled_at = now() WHERE market_id = $1", [m.id]);
      console.log(`[battles] ${m.id} decided before trading ended — liquidity pulled: ${sig ?? "none left"}`);
    } catch (e) { console.warn(`[battles] liquidity pull failed for ${m.id}: ${(e as Error).message}`); }
  }
  // Picks closed early (OFF by default since house repricing; CLOSE_DECIDED=on turns it back on): open battles whose
  // result already looks decided (Hypewar's estimate ≥ 95% for one side) while on-chain trading is still open get the
  // house's liquidity pulled. Picks now stay open to the end like on Polymarket, and repricing (below) keeps the price
  // at the estimate; results that are a known fact (line crossed, went live) are still pulled by the line watcher.
  const scanDue = Date.now() - lastDecidedScan >= DECIDED_SCAN_MS;
  if (scanDue) lastDecidedScan = Date.now();
  if (process.env.CLOSE_DECIDED === "on" && scanDue) {
    const { rows: open } = await pool.query<MarketRow>(
      `SELECT m.* FROM markets m WHERE m.status = 'open' AND m.picks_closed_at IS NULL AND m.market_pda IS NOT NULL
       AND m.hidden_at IS NULL AND m.kind NOT IN ('group_leg', 'go_live') AND m.end_ts > now()
       AND m.creator IS NULL ORDER BY m.end_ts`); // a creator's pool isn't the house's to pull: it stays tradeable
    let closed = 0;
    for (const m of open) {
      if (closed >= DECIDED_PER_PASS) break;
      if (tradingEndOf(m) <= Date.now() + 60_000) continue;
      await endsDue();
      const p = (await modelFor(m).catch(() => null))?.p;
      if (!looksDecided(m, p, Date.now())) continue;
      try {
        const sig = await withdrawAllLp(new PublicKey(m.market_pda!));
        await pool.query("UPDATE markets SET picks_closed_at = now(), picks_closed_p = $2 WHERE id = $1 AND picks_closed_at IS NULL", [m.id, p]);
        closed++;
        console.log(`[battles] ${m.id} looks decided (estimate ${(p! * 100).toFixed(0)}% for side A) — picks closed, liquidity pulled: ${sig ?? "none left"}`);
      } catch (e) { console.warn(`[battles] picks-closed pull failed for ${m.id}: ${(e as Error).message}`); }
    }
  }
  // House repricing: nobody picks most battles, so their price would stay at the opening odds while the live numbers
  // move (tw-29: tarik leading at 50/50), and anyone could buy the leader cheap from the house's liquidity. Every
  // minute, an open battle whose price is REPRICE_GAP (4 points) or more off Hypewar's estimate gets a swap from the
  // house that moves it to the estimate, up to REPRICE_MAX_MUSDC per battle. Off switch: REPRICE=off.
  if (process.env.REPRICE !== "off" && scanDue) await repricePass(endsDue);
  // Settled markets whose liquidity hasn't been pulled back yet (a few per tick, in random order so a market that
  // keeps failing can't hold a slot forever).
  const { rows: settled } = await pool.query<MarketRow>(
    "SELECT m.* FROM markets m JOIN resolutions r ON r.market_id = m.id WHERE m.status = 'resolved' AND r.lp_recovered_at IS NULL AND m.market_pda IS NOT NULL ORDER BY random() LIMIT 3");
  for (const m of settled) {
    await endsDue();
    try { await recoverLp(m); } catch (e) { console.warn(`[battles] LP recovery failed for ${m.id}: ${(e as Error).message}`); }
  }
}

/** One repricing pass (see tick): at most REPRICE_PER_PASS swaps, the biggest gaps first. */
async function repricePass(endsDue: () => Promise<void>) {
  const { rows: open } = await pool.query<MarketRow & { house_reprice_spent: number }>(
    `SELECT m.* FROM markets m WHERE m.status = 'open' AND m.picks_closed_at IS NULL AND m.market_pda IS NOT NULL
     AND m.hidden_at IS NULL AND m.kind NOT IN ('group_leg', 'go_live') AND m.end_ts > now()
     AND m.creator IS NULL`); // a creator's battle keeps the odds they chose: traders move it, not the house
  const live = open.filter((m) => tradingEndOf(m) > Date.now() + 120_000 && Number(m.house_reprice_spent) < REPRICE_MAX_MUSDC
    && (repriceSkipUntil.get(m.id) ?? 0) <= Date.now());
  if (!live.length) return;
  const prices = await pricesFor(live.map((m) => m.market_pda)); // cached chain prices, to pick candidates cheaply
  const gaps: { m: (typeof live)[number]; p: number; gap: number }[] = [];
  for (const m of live) {
    const price = prices[m.market_pda]?.p;
    const p = (await modelFor(m).catch(() => null))?.p;
    if (typeof price !== "number" || typeof p !== "number" || !Number.isFinite(p)) continue;
    if (Math.abs(p - price) >= REPRICE_GAP) gaps.push({ m, p, gap: Math.abs(p - price) });
  }
  gaps.sort((x, y) => y.gap - x.gap);
  for (const { m, p } of gaps.slice(0, REPRICE_PER_PASS)) {
    await endsDue();
    try {
      const t = await repriceMarket(m.market_pda, p, REPRICE_MAX_MUSDC - Number(m.house_reprice_spent));
      if (t === "empty") {
        // The pool has no liquidity left (ours was pulled earlier), so it can't be traded and its price is only the
        // opening odds: close picks so the page shows Hypewar's estimate instead (tw-73 sat at 50/50 at 98%).
        await pool.query("UPDATE markets SET picks_closed_at = now(), picks_closed_p = $2 WHERE id = $1 AND picks_closed_at IS NULL", [m.id, p]);
        console.log(`[battles] ${m.id} has no liquidity left — picks closed, showing the estimate (${(p * 100).toFixed(0)}% for side A)`);
        continue;
      }
      if (!t) { repriceSkipUntil.set(m.id, Date.now() + REPRICE_BACKOFF_MS); continue; } // nothing to do: don't hold a slot
      forgetPrice(m.market_pda);
      await pool.query("UPDATE markets SET house_repriced_at = now(), house_repriced_p = $2, house_reprice_spent = house_reprice_spent + $3 WHERE id = $1",
        [m.id, p, t.amount / 1e6]);
      console.log(`[battles] ${m.id} repriced ${(t.priceBefore * 100).toFixed(0)}% → ${(t.priceAfter * 100).toFixed(0)}% (estimate ${(p * 100).toFixed(0)}%), house paid ${(t.amount / 1e6).toFixed(2)} mUSDC${t.capped ? " (budget reached)" : ""}: ${t.sig}`);
    } catch (e) {
      // A market that keeps failing (e.g. the house wallet is short of mUSDC) waits, so it can't take a slot every pass.
      repriceSkipUntil.set(m.id, Date.now() + REPRICE_BACKOFF_MS);
      console.warn(`[battles] reprice failed for ${m.id}: ${(e as Error).message.slice(0, 200)}`);
    }
  }
}
const REPRICE_PER_PASS = 5;
const REPRICE_BACKOFF_MS = 10 * 60_000;
/** Markets the last pass couldn't or didn't need to trade, and until when to leave them out. */
const repriceSkipUntil = new Map<string, number>();

const TICK_TIMEOUT_MS = 5 * 60_000;
/** How often open battles are checked against Hypewar's estimate (repricing, and the optional early close), and how
 *  many may be closed per pass. */
const DECIDED_SCAN_MS = Number(process.env.DECIDED_SCAN_SECONDS ?? 60) * 1000;
const DECIDED_PER_PASS = 10;
let lastDecidedScan = 0;

/** Run `fn` only if this process gets the session advisory lock `lockId` (one runner across API instances). */
async function withTryLock(lockId: number, what: string, fn: (lockLost: () => boolean) => Promise<void>) {
  const db = await pool.connect();
  let broken: Error | undefined;
  const onErr = (e: Error) => { broken = e; console.warn(`[battles] ${what} lock connection error: ${e.message}`); };
  db.on("error", onErr); // a dropped connection mid-run must not crash the process
  try {
    const { rows } = await db.query<{ ok: boolean }>("SELECT pg_try_advisory_lock($1) AS ok", [lockId]);
    if (!rows[0].ok) return;
    try {
      await fn(() => broken !== undefined); // the lock is held until the work really finishes (no overlapping runs)
    } finally {
      await db.query("SELECT pg_advisory_unlock($1)", [lockId]).catch((e) => { broken = e; });
    }
  } finally {
    db.off("error", onErr);
    db.release(broken); // destroy a connection that may still hold the lock
  }
}

async function lockedTick() {
  await withTryLock(LOCK_ID, "tick", async (lockLost) => {
    const slow = setTimeout(() => console.warn(`[battles] tick still running after ${TICK_TIMEOUT_MS / 60_000} min`), TICK_TIMEOUT_MS);
    try { await tick(lockLost); } finally { clearTimeout(slow); }
  });
}

/**
 * Line watcher. A peak over/under is decided the moment the viewer count passes the line, and a go-live market the
 * moment the stream starts — both public on Twitch in real time. The worker's regular readings come every 1–5 minutes,
 * so in between anyone calling pm-AMM directly could buy the known winner from the house's liquidity at the old price.
 * Every WATCH_SECONDS (15 s) this reads every such market still trading in one Helix call per 100 channels; a market
 * that crossed gets its deciding reading right away (liquidity pulled first, then the end memo and the proposed
 * result — the same path as the worker's own reading). Runs beside the tick, under a lock of its own: a tick can take
 * minutes. Off switch: WATCH_SECONDS=0.
 */
const WATCH_MS = Number(process.env.WATCH_SECONDS ?? 15) * 1000;
const WATCH_LOCK_ID = 7_310_446;
async function watchLines(lockLost: () => boolean) {
  const { rows } = await pool.query<MarketRow>(
    `SELECT * FROM markets WHERE status = 'open' AND market_pda IS NOT NULL AND hidden_at IS NULL AND end_ts > now()
     AND ((kind = 'over_under' AND metric = 'peak_viewers') OR kind = 'go_live') ORDER BY end_ts`);
  const trading = rows.filter((m) => tradingEndOf(m) > Date.now() + 5_000); // after that nobody can trade
  for (let i = 0; i < trading.length; i += 100) {
    const chunk = trading.slice(i, i + 100);
    const streams = await getStreamsById([...new Set(chunk.map((m) => m.side_a.id))]);
    for (const m of chunk) {
      if (lockLost()) throw new LockLost("line watcher");
      const s = streams.body.data.find((x) => x.user_id === m.side_a.id);
      const decides = crossesLine(m);
      if (!s || !decides) continue;
      const v = m.kind === "go_live" ? Math.floor(new Date(s.started_at).getTime() / 1000) : s.viewer_count;
      if (!decides({ a: v })) continue;
      try {
        const snap = await decideEarly(m, { endIf: decides, onDecided: () => pullNow(m), streams });
        if (snap?.memo !== "end") continue;
        console.log(`[battles] ${m.id} decided between readings (${snap.values.a}) — ${snap.lpPulled ? "liquidity pulled" : "liquidity pull failed, retried by the worker"}`);
      } catch (e) {
        console.warn(`[battles] line watcher failed for ${m.id}: ${(e as Error).message}`);
      }
    }
  }
}

let running = false;
let watching = false;
let stopping = false;
let tickStartedAt = 0;
let lastTickEndedAt = Date.now();
/** For /health: when the last tick finished (a tick normally takes seconds to a few minutes). */
export const workerStatus = () => ({ running, tickStartedAt, lastTickEndedAt });
/** A tick running this long is hung on something that never returns (every query and on-chain call has its own
 *  timeout, so a slow tick is minutes, not this). */
const STUCK_TICK_MS = 45 * 60_000;
/** Shutdown: start no new tick. Resolves once the current tick (if any) is done — it may be sending a transaction. */
export async function stopWorker(maxWaitMs: number) {
  stopping = true;
  const until = Date.now() + maxWaitMs;
  while ((running || watching) && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
}

export function startWorker(intervalMs = 60_000) {
  const loop = async () => {
    if (running || stopping) return;
    const started = Date.now();
    running = true;
    tickStartedAt = started;
    try { await lockedTick(); } catch (e) { console.warn(`[battles] tick error: ${(e as Error).message}`); } finally { running = false; lastTickEndedAt = Date.now(); }
    // The next tick one interval after this one STARTED, or right away if it overran (a fixed interval skipped a beat
    // after a slow tick, which could push the next battle's end reading out of its window).
    if (!stopping) setTimeout(loop, Math.max(1_000, intervalMs - (Date.now() - started)));
  };
  loop();
  if (WATCH_MS > 0) {
    const watch = async () => {
      if (stopping) return;
      watching = true;
      try { await withTryLock(WATCH_LOCK_ID, "line watcher", watchLines); } catch (e) { console.warn(`[battles] line watcher error: ${(e as Error).message}`); } finally { watching = false; }
      if (!stopping) setTimeout(watch, WATCH_MS);
    };
    setTimeout(watch, WATCH_MS);
  }
  // Last resort for a hung tick: no end readings would be taken until someone noticed. Exit with an error so Railway
  // restarts the service; the new worker picks up where this one stopped (every step is safe to repeat).
  setInterval(() => {
    if (!running || Date.now() - tickStartedAt < STUCK_TICK_MS) return;
    console.error(`[battles] tick hung for ${Math.round((Date.now() - tickStartedAt) / 60_000)} min — exiting so the service restarts`);
    process.exit(1);
  }, 60_000).unref();
  console.log(`[battles] worker every ${intervalMs / 1000}s, dispute window ${DISPUTE_MINUTES} min`);
}
