/**
 * Create many battles through the production admin API from a plan file: head-to-heads per duration and
 * peak-viewer over/unders whose line is set from the channel's current audience. Stops when the resolver runs
 * low on mUSDC or SOL.
 * Usage (from api/): node --env-file=../.env --import tsx src/scripts/create-batch.ts plan.json
 * Plan keys: <day|3d|week|month>_<peak|follow|ou>; values: [loginA, loginB] pairs, or logins for over/unders.
 */
import { readFileSync } from "node:fs";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { config } from "../config.js";
import { connection, resolverClient } from "../solana.js";
import { getStreams } from "../twitch.js";

const API = process.env.BATCH_API ?? "https://hypewar-production.up.railway.app";
const TOKEN = process.env.ADMIN_TOKEN;
if (!TOKEN) throw new Error("ADMIN_TOKEN missing");
const plan = JSON.parse(readFileSync(process.argv[2], "utf8")) as Record<string, (string | string[])[]>;
const DUR = {
  // House liquidity: 100 for head-to-heads (with 30, one 100 bet swung a 50/50 battle to 95–99%); over/unders use
  // OU_LIQUIDITY — their pools drift far from fair as the readings come in, and only a bet moves them.
  day: { minutes: 1440, liquidity: 100, factor: 1.25 },
  "3d": { minutes: 4320, liquidity: 100, factor: 1.4 },
  week: { minutes: 10080, liquidity: 100, factor: 1.6 },
  month: { minutes: 43200, liquidity: 100, factor: 2 },
};
const OU_LIQUIDITY = 30;
/** Round up to two significant figures (18,889 × 1.25 → 24,000). */
const nice = (x: number) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1); return Math.ceil(x / p) * p; };

const { kp } = await resolverClient();
const ata = getAssociatedTokenAddressSync(config.collateralMint, kp.publicKey);
const funds = async () => ({
  usdc: Number((await connection.getTokenAccountBalance(ata)).value.uiAmount),
  sol: (await connection.getBalance(kp.publicKey)) / 1e9,
});

const jobs: { body: Record<string, unknown>; label: string }[] = [];
for (const [key, items] of Object.entries(plan)) {
  const [dur, kind] = key.split("_") as [keyof typeof DUR, string];
  const d = DUR[dur];
  if (!d) throw new Error(`unknown duration "${dur}" in plan key ${key} (use ${Object.keys(DUR).join(", ")})`);
  for (const it of items) {
    if (kind === "ou") {
      const v = (await getStreams([it as string])).body.data[0]?.viewer_count ?? 0;
      if (!v) { console.log(`skip ${it} (${dur} o/u): offline now, no line`); continue; }
      const line = nice(v * d.factor);
      jobs.push({ label: `${it} over ${line} (${dur}, now ${v})`, body: { a: it, line, metric: "peak_viewers", minutes: d.minutes, liquidity: OU_LIQUIDITY } });
    } else {
      const [a, b] = it as string[];
      jobs.push({ label: `${a} vs ${b} ${kind} (${dur})`, body: { a, b, metric: kind === "peak" ? "peak_viewers" : "follower_gain", minutes: d.minutes, liquidity: d.liquidity } });
    }
  }
}
console.log(`${jobs.length} events planned`);
let ok = 0;
for (const j of jobs) {
  const f = await funds();
  if (f.usdc < Number(j.body.liquidity) + 5 || f.sol < 0.9) {
    console.log(`STOP: resolver low (mUSDC ${f.usdc}, SOL ${f.sol.toFixed(3)}) before ${j.label}`);
    break;
  }
  const post = () => fetch(`${API}/battles`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin-token": TOKEN },
    body: JSON.stringify(j.body),
  });
  let r = await post();
  let t = await r.text();
  // One slow retry, only for a 429 (rate limit, or another battle being created): refused before anything was sent.
  // Never retry a 400 or 5xx — the market may already be open on-chain, and a retry would open a duplicate.
  if (r.status === 429) {
    await new Promise((res) => setTimeout(res, 30_000));
    r = await post();
    t = await r.text();
  }
  if (r.ok) { ok++; console.log(`ok #${JSON.parse(t).id} ${j.label}`); }
  else console.log(`FAIL ${j.label}: ${r.status} ${t.slice(0, 160)}`);
  await new Promise((res) => setTimeout(res, Number(process.env.BATCH_GAP_MS ?? 10_000)));
}
const f = await funds();
console.log(`done: ${ok}/${jobs.length} created · resolver mUSDC ${f.usdc} SOL ${f.sol.toFixed(3)}`);
