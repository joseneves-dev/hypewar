# Hypewar — creator battles on Solana

Prediction markets on social numbers: head-to-head battles between streamers and influencers
("who gains more followers this week?", "higher peak viewers tonight?") and over/under markets,
priced by [pm-AMM](https://predict-pm-amm.dev) on Solana devnet.

Built for the Solana Foundation "Perps and Prediction Markets" hackathon (Dec 2026). Plan: [`docs/PLAN.md`](docs/PLAN.md).

## Layout

| Folder | What |
|---|---|
| `app/` | Frontend — Next.js 15 + React 19 + Tailwind 4 (Vireo template), Solana wallet adapter, pm-AMM SDK |
| `api/` | TypeScript: Hono REST API, Postgres, snapshotter (Twitch/YouTube), resolver (Memo evidence + pm-AMM resolve) |
| `docs/` | Plans |

No custom on-chain program: markets live in pm-AMM (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`),
evidence hashes are posted with the SPL Memo program.

## How odds, backing and settlement work

**Shares.** Every battle is a binary pm-AMM market: side A = YES, side B = NO. 1 mUSDC mints 1 YES + 1 NO,
and each winning share pays exactly 1 mUSDC. All collateral sits in the market's on-chain vault, so every
payout is fully funded up front.

**Odds.** The pool holds YES and NO reserves. The price of A (its implied chance) is
`P = Φ((reserveNo − reserveYes) / L_eff)`, with `L_eff = L₀ · √(time left)` (Paradigm's pm-AMM).
Betting on A takes YES out of the pool, so A's price rises. The payout multiplier is `1 / P`.
Each bet pays a 2% fee: half to the protocol, half to the market creator.

**Who backs it.** The market creator deposits liquidity (our resolver wallet on devnet) and is the
counterparty: the liquidity provider earns fees and the losing side's money, and loses when bettors beat
the odds. Liquidity shrinks with `√(time left)`, which limits losses to informed traders late in the window.
After settlement the LP withdraws what is left.

**Starting odds.** Real battles don't open at a free 50/50. For peak-viewer battles the starting price is
side A's share of current live viewers, pulled 20% toward even and clamped to 15–85%
(e.g. 15,300 vs 13,200 viewers ≈ 53/47; 32,600 vs 18,400 ≈ 61/39). Follower-gain battles start at 50/50 (both gains start at 0).

**Settlement.** The API reads the official Twitch Helix API every minute and keeps every raw response as
public evidence (`/evidence/<battle>/<time>.json`). At the start and end it posts the sha256 of the
snapshot on Solana with a Memo, so anyone can check the files weren't changed. At the end it proposes the
outcome (peak viewers: highest reading per side; follower gain: last − first), waits out a dispute window
(60 min by default), then calls pm-AMM `resolveMarket`. Winners claim from **My bets**.

**Honest limits (devnet hackathon build)**
- **Ties / missing data:** pm-AMM markets are binary with no refund leg, so a tie or missing data settles
  **NO** and is flagged on the battle. A production version would add a refund path.
- **Late bets:** the app stops taking bets in the last 10% of a battle (the result is often clear from
  public data by then). The pm-AMM market itself stays open on-chain until it ends.
- **Centralised resolver:** one key proposes and resolves; mitigated by public raw evidence, on-chain
  hashes and the dispute window. Roadmap: bonded optimistic resolution / multiple resolvers.
- **Consent:** demo markets on public streamers are labelled "not affiliated". Production lists only
  creators who opt in (bio-code verification).
- Devnet test tokens only — no real money.

## Dev

```bash
cp .env.example .env          # fill in Twitch / YouTube keys
docker compose watch          # db :5434, api :8787, app :3000 (hot reload)
```

Devnet resolver wallet (creates and resolves markets):

```bash
cd api
npm run wallet:new            # writes api/.secrets/resolver.json (gitignored), gets mUSDC
# devnet SOL: https://faucet.solana.com
npm run pmamm:smoke           # create market -> buy YES/NO -> resolve -> claim
```
