import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { pool } from "./db.js";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations");

/** Two instances booting together (a deploy overlapping the old container, or a scale-up) must not both apply the
 *  same files: every run holds this session advisory lock on one connection, and reads what's done only once it has it. */
const MIGRATE_LOCK_ID = 7_310_450;
/** How long to wait for another instance's run; past it this boot fails (Railway restarts it) instead of hanging. */
const MIGRATE_LOCK_WAIT = "45s";

export async function migrate(): Promise<void> {
  const client = await pool.connect();
  let broken: Error | undefined;
  const onErr = (e: Error) => { broken = e; console.warn(`[migrate] connection error: ${e.message}`); };
  client.on("error", onErr); // a checked-out connection dropping must not crash the process
  try {
    try {
      await client.query(`SET lock_timeout = '${MIGRATE_LOCK_WAIT}'`);
      await client.query("SELECT pg_advisory_lock($1)", [MIGRATE_LOCK_ID]);
      await client.query("RESET lock_timeout");
    } catch (e) {
      broken ??= e as Error; // don't hand a connection with a changed lock_timeout back to the pool
      throw new Error(`[migrate] could not get the migration lock (another instance migrating?): ${(e as Error).message}`);
    }
    try {
      await client.query(
        "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
      );
      const done = new Set((await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
      const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
      for (const f of files) {
        if (done.has(f)) continue;
        const sql = await readFile(path.join(dir, f), "utf8");
        try {
          await client.query("BEGIN");
          await client.query(sql);
          await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
          await client.query("COMMIT");
          console.log(`[migrate] applied ${f}`);
        } catch (e) {
          await client.query("ROLLBACK").catch(() => {});
          throw e;
        }
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock($1)", [MIGRATE_LOCK_ID]).catch((e) => { broken ??= e; });
    }
  } finally {
    client.off("error", onErr);
    client.release(broken); // destroy a connection that may still hold the lock
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  migrate()
    .then(() => pool.end())
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
