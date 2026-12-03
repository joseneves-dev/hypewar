# Hypewar — creator battles on Solana

Prediction markets on social numbers: head-to-head battles between streamers and influencers
("who gains more followers this week?", "higher peak viewers tonight?") and over/under markets,
priced by [pm-AMM](https://predict-pm-amm.dev) on Solana devnet.

Built for the Solana Foundation "Perps and Prediction Markets" hackathon (Dec 2026). Plan: [`docs/PLAN.md`](docs/PLAN.md).

## Layout

| Folder | What |
|---|---|
| `app/` | Frontend — Next.js 15 + React 19 + Tailwind 4 (Vireo template), Solana wallet adapter, pm-AMM SDK |
| `backend/` | TypeScript: Hono API, Postgres, snapshotter (Twitch/YouTube), resolver (Memo evidence + pm-AMM resolve) |
| `docs/` | Plans |

No custom on-chain program: markets live in pm-AMM (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`),
evidence hashes are posted with the SPL Memo program.

## Dev

```bash
cp .env.example .env          # fill in Twitch / YouTube keys
docker compose watch          # db :5434, backend :8787, app :3000 (hot reload)
```

Devnet resolver wallet (creates and resolves markets):

```bash
cd backend
npm run wallet:new            # writes backend/.secrets/resolver.json (gitignored), gets mUSDC
# devnet SOL: https://faucet.solana.com
npm run pmamm:smoke           # create market -> buy YES/NO -> resolve -> claim
```
