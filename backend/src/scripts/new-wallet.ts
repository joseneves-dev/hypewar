// Creates the devnet resolver wallet (market creator + resolver). Never use it on mainnet.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { config } from "../config.js";
import { connection, faucetMusdc } from "../solana.js";

const file = config.resolverKeypairPath;
if (existsSync(file)) {
  console.log(`Wallet already exists at ${file} — not overwriting.`);
  process.exit(0);
}
const kp = Keypair.generate();
await mkdir(path.dirname(file), { recursive: true });
await writeFile(file, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
console.log(`Resolver wallet: ${kp.publicKey.toBase58()} (saved to ${file})`);

try {
  const sig = await connection.requestAirdrop(kp.publicKey, 1 * LAMPORTS_PER_SOL);
  await connection.confirmTransaction(sig, "confirmed");
  console.log("Airdropped 1 devnet SOL");
} catch (e) {
  console.warn(`SOL airdrop failed (${(e as Error).message}). Use https://faucet.solana.com with the address above.`);
}
try {
  await faucetMusdc(kp.publicKey.toBase58());
  console.log("Received 1,000 mUSDC from the pm-AMM faucet");
} catch (e) {
  console.warn(`mUSDC faucet failed: ${(e as Error).message}`);
}
