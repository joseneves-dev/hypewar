/* Raw Twitch responses, served at /evidence/<battle>/<file>.
 * A reading anchored on Solana (start, end, or the one that decided an over/under early) keeps a file of its own, so its
 * sha256 is the hash of that file. Every other reading is one line in a file per battle per day, readings-<date>.txt,
 * and its sha256 is the hash of that line. One file per reading filled the 0.5 GB volume: each ~300-byte reading took a
 * 4 KB disk block, ~13,600 of them a day. */
import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "./db.js";

export const EVIDENCE_DIR = path.resolve(process.env.EVIDENCE_DIR ?? "evidence");
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const dayOf = (t: Date) => t.toISOString().slice(0, 10);
const dailyName = (day: string) => `readings-${day}.txt`;

/** Save one reading's document (JSON on one line); returns the path it is served at. */
export async function saveEvidence(marketId: string | number, t: Date, doc: string, ownFile: boolean): Promise<string> {
  if (doc.includes("\n")) throw new Error("evidence document must be one line");
  const dir = path.join(EVIDENCE_DIR, String(marketId));
  await mkdir(dir, { recursive: true });
  const file = ownFile ? `${t.getTime()}.json` : dailyName(dayOf(t));
  if (ownFile) await writeFile(path.join(dir, file), doc);
  else await appendFile(path.join(dir, file), doc + "\n");
  return `/evidence/${marketId}/${file}`;
}

const linesOf = (text: string) => text.split("\n").filter(Boolean);

/**
 * Copy per-reading files into the daily file `readings-<day>.txt` in `dir`. A file is copied only if its content still
 * hashes to the sha256 on record; a line already in the daily file is not added twice (so a re-run after a crash is
 * safe). Returns the files whose reading is now in the daily file: the caller points the database at the daily file,
 * then removes them.
 */
export async function mergeIntoDaily(dir: string, day: string, entries: { file: string; sha256: string }[]): Promise<string[]> {
  const target = path.join(dir, dailyName(day));
  const before = await readFile(target, "utf8").catch(() => "");
  const have = new Set(linesOf(before).map(sha256));
  const add: string[] = [];
  const copied: { file: string; sha256: string }[] = [];
  for (const e of entries) {
    const doc = await readFile(path.join(dir, e.file), "utf8").catch(() => null);
    if (doc === null || doc.includes("\n") || sha256(doc) !== e.sha256) continue;
    if (!have.has(e.sha256)) { add.push(doc); have.add(e.sha256); }
    copied.push(e);
  }
  // A line cut short by a crash stays on a line of its own.
  if (add.length) await appendFile(target, (before && !before.endsWith("\n") ? "\n" : "") + add.join("\n") + "\n");
  const after = new Set(linesOf(await readFile(target, "utf8").catch(() => "")).map(sha256));
  return copied.filter((e) => after.has(e.sha256)).map((e) => e.file);
}

/** Separate from the worker's lock, so readings keep being taken while old files are merged. */
const COMPACT_LOCK_ID = 7_310_443;

/**
 * Merge the per-reading files of past days (UTC) into daily files. Kept as they are: every reading the battle page
 * links or a result rests on (anchored on Solana, a result's end reading, a battle's first reading), files the database
 * doesn't know, and today's files (the worker may still be writing today's daily file).
 */
export async function compactEvidence(): Promise<{ merged: number; kept: number }> {
  const db = await pool.connect();
  let broken: Error | undefined;
  const onErr = (e: Error) => { broken = e; console.warn(`[evidence] lock connection error: ${e.message}`); };
  db.on("error", onErr);
  try {
    const { rows: lock } = await db.query<{ ok: boolean }>("SELECT pg_try_advisory_lock($1) AS ok", [COMPACT_LOCK_ID]);
    if (!lock[0].ok) return { merged: 0, kept: 0 };
    try {
      const { rows } = await pool.query<{ market_id: string; raw_path: string; sha256: string; keep: boolean }>(
        `WITH first AS (SELECT market_id, min(taken_at) AS t FROM snapshots GROUP BY market_id),
              ev AS (SELECT DISTINCT evidence_sha256 AS h FROM resolutions)
         SELECT s.market_id::text, s.raw_path, min(s.sha256) AS sha256,
                bool_or(s.memo_sig IS NOT NULL OR s.sha256 IN (SELECT h FROM ev) OR s.taken_at = f.t) AS keep
         FROM snapshots s JOIN first f USING (market_id)
         WHERE s.raw_path ~ '^/evidence/[0-9]+/[0-9]+\\.json$'
         GROUP BY s.market_id, s.raw_path`);
      const today = dayOf(new Date());
      const groups = new Map<string, { marketId: string; day: string; entries: { file: string; sha256: string }[] }>();
      let kept = 0;
      for (const r of rows) {
        const file = path.posix.basename(r.raw_path);
        const day = dayOf(new Date(Number(file.slice(0, -5))));
        if (r.keep || day >= today) { kept++; continue; }
        const key = `${r.market_id}/${day}`;
        if (!groups.has(key)) groups.set(key, { marketId: r.market_id, day, entries: [] });
        groups.get(key)!.entries.push({ file, sha256: r.sha256 });
      }
      let merged = 0;
      for (const g of groups.values()) {
        const dir = path.join(EVIDENCE_DIR, g.marketId);
        const done = await mergeIntoDaily(dir, g.day, g.entries);
        if (!done.length) continue;
        await pool.query("UPDATE snapshots SET raw_path = $3 WHERE market_id = $1 AND raw_path = ANY($2)",
          [g.marketId, done.map((f) => `/evidence/${g.marketId}/${f}`), `/evidence/${g.marketId}/${dailyName(g.day)}`]);
        for (const f of done) await unlink(path.join(dir, f)).catch(() => {});
        merged += done.length;
      }
      return { merged, kept };
    } finally {
      await db.query("SELECT pg_advisory_unlock($1)", [COMPACT_LOCK_ID]).catch((e) => { broken = e; });
    }
  } finally {
    db.off("error", onErr);
    db.release(broken);
  }
}

/** Merge shortly after start, then every 6 hours. Errors are logged; the next run picks up where this one stopped. */
export function startEvidenceCompaction() {
  const run = () => compactEvidence().then(
    (r) => { if (r.merged) console.log(`[evidence] merged ${r.merged} readings into daily files (${r.kept} kept as they are)`); },
    (e) => console.warn(`[evidence] compaction failed: ${(e as Error).message}`));
  setTimeout(run, 60_000).unref();
  setInterval(run, 6 * 3_600_000).unref();
}
