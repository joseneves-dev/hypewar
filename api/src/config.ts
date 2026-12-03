import { PublicKey } from "@solana/web3.js";

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined || v === "") throw new Error(`Missing env var ${name}`);
  return v;
}

export const config = {
  port: Number(env("PORT", "8787")),
  databaseUrl: env("DATABASE_URL", "postgres://hypewar:hypewar@localhost:5434/hypewar"),
  rpcUrl: env("SOLANA_RPC_URL", "https://api.devnet.solana.com"),
  resolverKeypairPath: env("RESOLVER_KEYPAIR_PATH", ".secrets/resolver.json"),
  pmAmmProgramId: new PublicKey(env("PM_AMM_PROGRAM_ID", "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y")),
  collateralMint: new PublicKey(env("COLLATERAL_MINT", "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ")),
  faucetUrl: env("PM_AMM_FAUCET_URL", "https://pm-amm-devnet.vercel.app/api/faucet"),
  twitchClientId: process.env.TWITCH_CLIENT_ID ?? "",
  twitchClientSecret: process.env.TWITCH_CLIENT_SECRET ?? "",
  youtubeApiKey: process.env.YOUTUBE_API_KEY ?? "",
};
