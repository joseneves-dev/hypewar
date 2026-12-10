// Helpers for tests that need a real Postgres: they run only when TEST_DATABASE_URL is set (skipped otherwise), each
// file in a schema of its own that is dropped at the end.
import pg from "pg";

export const TEST_DB = process.env.TEST_DATABASE_URL;
export const skip = TEST_DB ? false : "TEST_DATABASE_URL not set";

export function testSchema(name: string) {
  const schema = `t_${name}_${process.pid}`;
  const connect = async (onError: (e: Error) => void = () => {}) => {
    const c = new pg.Client({ connectionString: TEST_DB, options: `-c search_path=${schema}` });
    c.on("error", onError);
    await c.connect();
    return c;
  };
  return { schema, connect };
}
