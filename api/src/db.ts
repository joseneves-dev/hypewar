import pg from "pg";
import { config } from "./config.js";

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
// An idle client erroring (Postgres restart, network blip) must not crash the process: log it, pg replaces it.
pool.on("error", (e) => console.warn(`[db] idle client error: ${e.message}`));
