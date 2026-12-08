// Admin: decided markets whose on-chain trading is still open, and our LP shares on them.
//   npx tsx --env-file=../.env src/scripts/pull-lp.ts               list only
//   npx tsx --env-file=../.env src/scripts/pull-lp.ts --withdraw 42   withdraw all our liquidity from battle 42 ("all": every one listed)
// The worker does this by itself for every market decided early (see needsLpPull / the liquidity pull in tick()).
import { PublicKey } from "@solana/web3.js";
import { TRADING_SHARE } from "../outcome.js";
import { lpShares, withdrawAllLp } from "../lp.js";

const API = process.env.API_URL ?? "https://www.hypewar.fun/api/hw"; // reads go through the site (the API itself only answers it)
const battles = (await fetch(`${API}/battles`).then((r) => r.json())) as { id: string; kind: string; title: string; status: string; market_pda: string | null; start_ts: string; end_ts: string }[];
const now = Date.now();
const target = process.argv.includes("--withdraw") ? process.argv[process.argv.indexOf("--withdraw") + 1] : null;
for (const b of battles) {
  if (!b.market_pda || !["proposed", "review"].includes(b.status)) continue;
  const start = new Date(b.start_ts).getTime();
  const tradingEnd = start + (new Date(b.end_ts).getTime() - start) * TRADING_SHARE;
  if (tradingEnd <= now) continue;
  if (target && target !== "all" && b.id !== target) continue;
  const pda = new PublicKey(b.market_pda);
  const { shares } = await lpShares(pda);
  console.log(`${b.id} ${b.kind} ${b.title.slice(0, 34).padEnd(34)} trading open until ${new Date(tradingEnd).toISOString().slice(0, 16)} | our LP: ${shares > 0n ? "yes" : "none"}`);
  if (target && shares > 0n) console.log(`  withdrawn: ${await withdrawAllLp(pda)}`);
}
