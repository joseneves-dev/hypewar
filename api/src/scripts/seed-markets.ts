// Creates one real pm-AMM market on devnet for each live demo battle and writes
// the addresses to app/src/hypewar/onchain.json (demo id -> market PDA), so the
// frontend can read live prices and place real bets. Skips ids already seeded.
//
//   npx tsx src/scripts/seed-markets.ts            (uses the resolver wallet)
//   DURATION_DAYS=5 LIQUIDITY=60 npx tsx src/scripts/seed-markets.ts
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolverClient } from "../solana.js";

// Demo battles that are live in app/src/hypewar/mock.ts, with their starting YES price.
const LIVE: { id: string; priceA: number }[] = [
  { id: "nova-vs-kairo-peak", priceA: 0.58 },
  { id: "mila-vs-dex-week", priceA: 0.44 },
  { id: "sable-20k", priceA: 0.67 },
  { id: "rook-100k", priceA: 0.31 },
  { id: "zed-vs-sable-subathon", priceA: 0.47 },
  { id: "pandora-vs-bruno-week", priceA: 0.62 },
  { id: "zed-15k-tonight", priceA: 0.54 },
  { id: "lumi-1m", priceA: 0.72 },
];

const DURATION_DAYS = Number(process.env.DURATION_DAYS ?? 5); // stays open through judging
const LIQUIDITY = Number(process.env.LIQUIDITY ?? 60); // mUSDC per market

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../../../app/src/hypewar/onchain.json");
const apiCopy = path.resolve(here, "../demo-markets.json"); // the API only prices known markets
const map: Record<string, string> = existsSync(out) ? JSON.parse(await readFile(out, "utf8")) : {};

const { client, kp } = await resolverClient();
console.log(`creator/resolver wallet ${kp.publicKey.toBase58()}`);

for (const { id, priceA } of LIVE) {
  if (map[id]) {
    console.log(`skip ${id} (already ${map[id]})`);
    continue;
  }
  const res = await client.send.createMarket({
    name: `HW ${id}`.slice(0, 32),
    durationSecs: Math.round(DURATION_DAYS * 86_400),
    initialPriceBps: Math.round(priceA * 10_000),
    depositUsdc: LIQUIDITY,
  });
  map[id] = String(res.marketPda);
  await writeFile(out, JSON.stringify(map, null, 2) + "\n");
  await writeFile(apiCopy, JSON.stringify(map, null, 2) + "\n");
  console.log(`created ${id} -> ${map[id]}  tx ${res.signature}`);
}
console.log(`wrote ${out}`);
