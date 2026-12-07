import pg from "pg";
import { config } from "./config.js";

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
// An idle client erroring (Postgres restart, network blip) must not crash the process: log it, pg replaces it.
pool.on("error", (e) => console.warn(`[db] idle client error: ${e.message}`));

/**
 * One transaction on a pooled connection. While a connection is checked out, pg-pool removes its own error handler,
 * so a connection dropping mid-transaction would crash the process: handle it here, and destroy that connection
 * instead of returning it to the pool.
 */
export async function inTx<T>(fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  let broken: Error | undefined;
  const onErr = (e: Error) => { broken = e; console.warn(`[db] connection error: ${e.message}`); };
  db.on("error", onErr);
  try {
    await db.query("BEGIN");
    const r = await fn(db);
    await db.query("COMMIT");
    return r;
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    db.off("error", onErr);
    db.release(broken);
  }
}
