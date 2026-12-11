import { readFile } from "node:fs/promises";
import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import anchor from "@anchor-lang/core";
import { PmAmmClient } from "@pm-amm/sdk";
import { config } from "./config.js";
import { houseCanSend } from "./faucetRules.js";

const { AnchorProvider, Wallet } = anchor;

export const connection = new Connection(config.rpcUrl, "confirmed");

const parseKey = (json: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(json) as number[]));

let resolver: Keypair | null = null;
/**
 * Resolver wallet (creates and resolves markets, posts memos).
 * Hosted: RESOLVER_KEYPAIR = the JSON byte array. Local: RESOLVER_KEYPAIR_PATH file.
 */
export async function loadResolver(): Promise<Keypair> {
  if (!resolver) resolver = parseKey(process.env.RESOLVER_KEYPAIR ?? (await readFile(config.resolverKeypairPath, "utf8")));
  return resolver;
}

let faucet: Keypair | null | undefined;
/** Optional separate wallet that pays the SOL faucet (FAUCET_KEYPAIR); falls back to the resolver. */
export async function loadFaucetPayer(): Promise<Keypair> {
  if (faucet === undefined) faucet = process.env.FAUCET_KEYPAIR ? parseKey(process.env.FAUCET_KEYPAIR) : null;
  return faucet ?? loadResolver();
}

/** pm-AMM client that signs with the resolver wallet (market creator + resolver). */
export async function resolverClient(): Promise<{ client: PmAmmClient; kp: Keypair }> {
  const kp = await loadResolver();
  const provider = new AnchorProvider(connection, new Wallet(kp), { commitment: "confirmed" });
  return { client: PmAmmClient.fromProvider(provider, config.pmAmmProgramId, config.collateralMint), kp };
}

/** Rejects if `p` doesn't settle within `ms` (so one hung call can't block the faucet or worker). The timer is
 *  cleared once the race settles, so a finished call doesn't keep a CLI script alive until it fires. */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`${what} timed out`)), ms); });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/** Devnet only: 1,000 mUSDC from the pm-AMM faucet (1 claim/wallet/hour). A third-party service: it can be down or
 *  paused (it was on 11 Dec 2026), and then faucet.ts falls back to sendHouseMusdc. */
export async function faucetMusdc(wallet: string): Promise<void> {
  const res = await fetch(config.faucetUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`faucet ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/**
 * The house's own mUSDC to `wallet` (the fallback when the pm-AMM faucet is down): `amount` base units from the
 * resolver's token account, which also holds the house liquidity, so `floor` base units always stay there. Creates the
 * wallet's token account when it has none (the resolver pays its rent and the fee). Resolves to false, sending nothing,
 * when the house would go under its floor.
 */
export async function sendHouseMusdc(wallet: PublicKey, amount: bigint, floor: bigint): Promise<boolean> {
  const house = await loadResolver();
  const from = getAssociatedTokenAddressSync(config.collateralMint, house.publicKey);
  const bal = await withTimeout(connection.getTokenAccountBalance(from), 8_000, "house mUSDC");
  if (!houseCanSend(BigInt(bal.value.amount), amount, floor)) return false;
  const to = getAssociatedTokenAddressSync(config.collateralMint, wallet);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(house.publicKey, to, wallet, config.collateralMint),
    createTransferCheckedInstruction(from, config.collateralMint, to, house.publicKey, amount, bal.value.decimals),
  );
  await withTimeout(sendAndConfirmTransaction(connection, tx, [house], { commitment: "confirmed" }), 20_000, "house mUSDC");
  return true;
}
