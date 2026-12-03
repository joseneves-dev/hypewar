// End-to-end pm-AMM check on devnet: create market -> buy YES and NO -> wait for expiry
// -> resolve YES -> claim winnings. Uses the resolver wallet (run `npm run wallet:new` first).
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { config } from "../config.js";
import { connection, resolverClient } from "../solana.js";

const DURATION = 330; // pm-AMM minimum is 300 s
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const { client, kp } = await resolverClient();
const ata = getAssociatedTokenAddressSync(config.collateralMint, kp.publicKey);
const balance = async () => (await connection.getTokenAccountBalance(ata).catch(() => null))?.value.uiAmount ?? 0;

console.log(`wallet ${kp.publicKey.toBase58()}  SOL ${(await connection.getBalance(kp.publicKey)) / 1e9}  mUSDC ${await balance()}`);

const created = await client.send.createMarket({
  name: "Hypewar smoke test: A vs B",
  durationSecs: DURATION,
  initialPriceBps: 5000,
  depositUsdc: 50,
});
const marketPda = new PublicKey(created.marketPda);
console.log(`created market ${marketPda.toBase58()}  tx ${created.signature}`);

// minOut 0 = no slippage protection; fine for a devnet smoke test only
console.log(`buy YES 5 mUSDC  tx ${await client.send.swap(marketPda, "usdcToYes", 5_000_000, 0)}`);
console.log(`buy NO  3 mUSDC  tx ${await client.send.swap(marketPda, "usdcToNo", 3_000_000, 0)}`);

const m = await client.fetchMarket(marketPda);
console.log("market account:", { endTs: m?.endTs?.toString(), resolved: m?.resolved });

const waitMs = (DURATION + 15) * 1000;
console.log(`waiting ${Math.round(waitMs / 1000)} s for expiry...`);
await sleep(waitMs);

console.log(`resolve YES  tx ${await client.send.resolveMarket(marketPda, "yes")}`);
console.log(`claim winnings  tx ${await client.send.claimWinnings(marketPda)}`);
console.log(`mUSDC after: ${await balance()}`);
console.log(`explorer: https://explorer.solana.com/address/${marketPda.toBase58()}?cluster=devnet`);
