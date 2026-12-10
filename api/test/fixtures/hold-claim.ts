// Child process for decisionClaim.test.ts: claims market argv[3] in schema argv[2], says "held", then waits to be killed.
import pg from "pg";
import { claimDecision } from "../../src/decisionClaim.ts";

const [schema, id] = process.argv.slice(2);
const connect = async (onError: (e: Error) => void) => {
  const c = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
  c.on("error", onError);
  await c.connect();
  return c;
};
const r = await claimDecision(id, connect);
console.log(typeof r === "string" ? r : "held");
setInterval(() => {}, 1_000);
