import { readFile } from "node:fs/promises";
import { Connection, Keypair } from "@solana/web3.js";
import anchor from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { config } from "./config.js";

const { AnchorProvider, Wallet } = anchor;

export const connection = new Connection(config.rpcUrl, "confirmed");

export async function loadResolver(): Promise<Keypair> {
  const raw = JSON.parse(await readFile(config.resolverKeypairPath, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

/** pm-AMM client that signs with the resolver wallet (market creator + resolver). */
export async function resolverClient(): Promise<{ client: PmAmmClient; kp: Keypair }> {
  const kp = await loadResolver();
  const provider = new AnchorProvider(connection, new Wallet(kp), { commitment: "confirmed" });
  return { client: PmAmmClient.fromProvider(provider, config.pmAmmProgramId, config.collateralMint), kp };
}

/** Devnet only: 1,000 mUSDC from the pm-AMM faucet (1 claim/wallet/hour). */
export async function faucetMusdc(wallet: string): Promise<void> {
  const res = await fetch(config.faucetUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet }),
  });
  if (!res.ok) throw new Error(`faucet ${res.status}: ${await res.text()}`);
}
