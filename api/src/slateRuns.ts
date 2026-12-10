// The daily slate's one row per UTC day (slate_runs, migration 014): who runs the day's slate, and whether it is done.
// Kept apart from slate.ts (no Twitch, no chain) so the SQL is tested against a real Postgres.
import type pg from "pg";

type Db = Pick<pg.Pool, "query">;

/** A run that created nothing and hasn't finished this long after it started died or failed: it may be taken again. */
export const SLATE_RETRY_AFTER = "30 minutes";

/** "free": nobody has the day (or its run created nothing and went stale) — fetch and try claimSlateDay.
 *  "done": the day's slate ran (or created at least one battle: never run it again). "wait": a run may be in progress. */
export async function slateDayState(db: Db, day: string): Promise<"free" | "done" | "wait"> {
  const { rows } = await db.query<{ done: boolean; stale: boolean }>(
    `SELECT (finished_at IS NOT NULL OR created_ids <> '{}') AS done, started_at < now() - $2::interval AS stale
     FROM slate_runs WHERE day = $1`, [day, SLATE_RETRY_AFTER]);
  if (!rows[0]) return "free";
  return rows[0].done ? "done" : rows[0].stale ? "free" : "wait";
}

/** Takes the day, atomically: a new row, or a stale one (unfinished, nothing created, started 30+ min ago) restarted.
 *  Of several instances (or retries) exactly one gets true. */
export async function claimSlateDay(db: Db, day: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `INSERT INTO slate_runs (day) VALUES ($1)
     ON CONFLICT (day) DO UPDATE SET started_at = now(), note = NULL
       WHERE slate_runs.finished_at IS NULL AND slate_runs.created_ids = '{}' AND slate_runs.started_at < now() - $2::interval
     RETURNING day`, [day, SLATE_RETRY_AFTER]);
  return rowCount === 1;
}

/** End of a run. `finished` false leaves the day open (nothing was created): it is taken again 30+ min later. */
export async function endSlateRun(db: Db, day: string, note: string | null, finished: boolean): Promise<void> {
  await db.query(
    `UPDATE slate_runs SET note = $2, finished_at = CASE WHEN $3::boolean THEN now() END WHERE day = $1`, [day, note, finished]);
}
