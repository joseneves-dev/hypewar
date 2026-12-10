// Who decides a market: the line watcher and the worker's tick (on this instance or another one, e.g. the old and the
// new container during a deploy) can all reach the deciding reading of the same market. Only one may pull the
// liquidity, post the end memo and propose.
//
// The claim is a session advisory lock on a dedicated connection, held for the whole decision. It lives exactly as
// long as the process that holds it: released when the decision finishes or fails, and freed by Postgres the moment
// that process dies (killed mid-deploy, OOM) — no fixed expiry, so a dead holder never blocks the market for minutes
// and a slow live holder is never taken over. markets.deciding_at (migration 013) is still set while a claim is held,
// for anyone looking at the table; it is informational only (a stale one left by a dead process is overwritten).
import type pg from "pg";
import { connectDedicated } from "./db.js";

/** First key of the two-int advisory lock (its own key space: the single-bigint locks elsewhere never collide). */
export const DECISION_LOCK_CLASS = 7_310_460;

export interface DecisionClaim {
  /** When the claim was taken (markets.deciding_at). */
  readonly at: Date;
  /** True once the claim's connection broke: the lock may be gone, so don't start anything irreversible. */
  lost(): boolean;
  /** Clears deciding_at and closes the connection (which frees the lock). Never throws. */
  release(): Promise<void>;
}

/** "busy": another live runner holds the claim. "closed": the market is no longer open (already decided). */
export type ClaimResult = DecisionClaim | "busy" | "closed";

type Connect = (onError: (e: Error) => void) => Promise<pg.Client>;

export async function claimDecision(id: string, connect: Connect = connectDedicated): Promise<ClaimResult> {
  let broken: Error | undefined;
  const db = await connect((e) => {
    broken = e;
    console.warn(`[battles] ${id} decision claim connection error: ${e.message}`);
  });
  const close = () => db.end().catch(() => {}); // ending the session frees the lock
  try {
    // Market ids are bigint; the lock's second key is int4. Ids past 2^31 would share a key with a smaller one:
    // at worst two such markets are decided one after the other, never both at once.
    const { rows } = await db.query<{ ok: boolean }>(
      "SELECT pg_try_advisory_lock($1::int, ($2::bigint % 2147483648)::int) AS ok", [DECISION_LOCK_CLASS, id]);
    if (!rows[0].ok) { await close(); return "busy"; }
    // Checked only once the lock is held: the previous holder may have proposed a moment ago.
    const r = await db.query<{ deciding_at: Date }>(
      `UPDATE markets SET deciding_at = date_trunc('milliseconds', clock_timestamp()) WHERE id = $1 AND status = 'open'
       RETURNING deciding_at`, [id]);
    if (!r.rows[0]) { await close(); return "closed"; }
    const at = r.rows[0].deciding_at;
    let released = false;
    return {
      at,
      lost: () => broken !== undefined,
      release: async () => {
        if (released) return;
        released = true;
        if (!broken) {
          await db.query("UPDATE markets SET deciding_at = NULL WHERE id = $1 AND deciding_at = $2", [id, at])
            .catch((e) => console.warn(`[battles] ${id} could not clear deciding_at: ${(e as Error).message}`));
        }
        await close();
      },
    };
  } catch (e) {
    await close();
    throw e;
  }
}
