// Headless check of the My bets path: buy 2 mUSDC of YES on one seeded market,
// then read YES/NO token balances for every seeded market (same method as the app).
import { readFile } from "node:fs/promises";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, unpackAccount } from "@solana/spl-token";
import { connection, resolverClient } from "../solana.js";

const onchain: Record<string, string> = JSON.parse(await readFile(new URL("../../../app/src/hypewar/onchain.json", import.meta.url), "utf8"));
const { client, kp } = await resolverClient();
const target = new PublicKey(onchain["nova-vs-kairo-peak"]);
console.log("buy YES 2 mUSDC on nova-vs-kairo-peak:", await client.send.swap(target, "usdcToYes", 2_000_000, 0));

for (const [id, addr] of Object.entries(onchain)) {
  const a = await client.fetchMarket(new PublicKey(addr));
  if (!a) continue;
  const atas = [getAssociatedTokenAddressSync(a.yesMint, kp.publicKey), getAssociatedTokenAddressSync(a.noMint, kp.publicKey)];
  const infos = await connection.getMultipleAccountsInfo(atas);
  const [yes, no] = infos.map((info, i) => (info ? Number(unpackAccount(atas[i], info).amount) / 1e6 : 0));
  if (yes || no) console.log(`${id}: YES ${yes.toFixed(4)}  NO ${no.toFixed(4)}  resolved=${a.resolved}`);
}
