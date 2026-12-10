<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="app/public/brand/hypewar-lockup.svg">
    <img src="app/public/brand/hypewar-lockup-light.svg" alt="Hypewar" height="56">
  </picture>
</p>

# Hypewar — creator battles on Solana

**Who will outhype who?** Hypewar runs prediction markets on head-to-head battles between streamers:
*"who hits the higher peak live viewers tonight?"*, *"who gains more Twitch followers this week?"*.
Fans pick a side with test USDC; odds come from [pm-AMM](https://predict-pm-amm.dev) on Solana devnet;
results are settled from the **official Twitch API**, with every raw reading kept as public evidence and
its hash posted on Solana.

Built for the Solana Foundation **Perps and Prediction Markets** hackathon (Dec 2026) — main track and
the *Best use of the pm-AMM* bounty. Live: **https://hypewar.fun** · X: [@hypewarfun](https://x.com/hypewarfun) · Demo video: *(coming with the submission)*

## Try it in 2 minutes
1. Open the app → **Play now**: a test wallet is created in your browser and funded automatically
   (1,000 mUSDC + a little SOL). No wallet app needed. *(Or connect Phantom / Solflare on Devnet and use
   wallet menu → Get test funds. MetaMask's Solana support has no Devnet yet.)*
2. Open a live battle, pick a side, bet $5 — the ticket links the transaction on Solana Explorer.
3. When the battle ends: end snapshot → dispute window → resolved on-chain → **My bets → Claim**.

## One settled battle, end to end
**Ludwig vs Gotaga**, higher peak live viewers, 4 Dec 21:45–23:45 UTC ([battle page](https://www.hypewar.fun/battles/tw-2)).
Gotaga peaked at 26,570 and Ludwig at 25,986, so Gotaga's side won. A real bet on it was paid out.

| Step | Proof |
|---|---|
| Start reading, hash on Solana | [Memo tx](https://explorer.solana.com/tx/LnNd4PZfoR11vofd2LxpwUmJgapBrTtGRJrscDB3TVvcRSLgi4khuJHobPz4NHqeAJZuGPVnmY6HxmS7vvhxYn7?cluster=devnet) · [raw Twitch response](https://www.hypewar.fun/evidence/2/1796420710591.json) |
| End reading, hash on Solana | [Memo tx](https://explorer.solana.com/tx/2tmTHqoAfodSg93iUGhbU98Fb9SFGLTwhVhCkh9RqYmtSPTwWC5zBP3SeL9HktvHcN4rYGP1cY3eWK5Fm6v3ycyp?cluster=devnet) · [raw Twitch response](https://www.hypewar.fun/evidence/2/1796427944022.json) |
| Resolved on pm-AMM | [resolve tx](https://explorer.solana.com/tx/4nLy43vSPBaMaZ7REHox9LgnMcXxDr5CJf8L86CykoSSaTqw68KnEQXLCq4G6mMscZX9TUwNwfMbBXvTbjuH7sY8?cluster=devnet) · [market account](https://explorer.solana.com/address/9UaMHRzsFNaTVfvKv6fNwCGNGq8vsay9WonpnjA6Bkir?cluster=devnet) |

## What's in it
- **Real battles** between live Twitch channels: snapshots every minute (Twitch Helix), raw JSON evidence
  for every reading (start and end readings at `/evidence/<battle>/<time>.json`, the rest one line each in
  `/evidence/<battle>/readings-<date>.txt`), sha256 posted with an SPL Memo at start and end, automatic
  settlement on pm-AMM after a dispute window.
- **Odds:** the crowd's price (pm-AMM) next to a time-aware **model** built from the live data
  (`P = Φ(lead ÷ σ√time left)`) — "Model vs crowd" on every battle.
- **Betting UI:** wallet connect (Wallet Standard), live on-chain quotes with slippage protection,
  positions read from chain, one-click claim, devnet faucet.
- **Over / under:** one channel against a line (*"Will X peak above 80,000 viewers tonight?"*), in its own
  section. YES = over; settled the same way (peak or follower gain vs the line; exactly on the line → review).
- **Go-live:** *"Will X go live on Twitch before 23:00 UTC?"* — settled on Twitch's own stream start time
  (`started_at`), so a stream that starts just before the deadline counts even if it is first seen a minute later;
  decided as soon as the channel goes live; a NO with missing readings goes to review (a short stream could hide there).
- **Who peaks highest:** 3–6 creators in one **pm-AMM group market** (`flows.createGroup`): one binary leg per
  creator, the highest peak's leg resolves YES and the rest NO in a single `resolveGroup` cascade. pm-AMM opens every
  leg at 1/N, so groups pair similar audiences; each leg shows a model price built from the calibrated head-to-head odds
  (P(i tops) ∝ ∏ p(i beats j)). A tie, or a reading gap in a losing leg, goes to review.
- **Real data only:** every battle on the site is a real Twitch battle with a real devnet market (no fictional numbers). The creator opt-in and self-serve creation screens are labelled previews.

## How odds, backing and settlement work

**Shares.** Every battle is a binary pm-AMM market: side A = YES, side B = NO. 1 mUSDC mints 1 YES + 1 NO,
and each winning share pays exactly 1 mUSDC. All collateral sits in the market's on-chain vault, so every
payout is fully funded up front.

**Crowd odds.** The pool holds YES and NO reserves. The price of A (its implied chance) is
`P = Φ((reserveNo − reserveYes) / L_eff)`, with `L_eff = L₀ · √(time left)` (Paradigm's pm-AMM).
Betting on A takes YES out of the pool, so A's price rises. Payout multiplier = `1 / P`.
Each bet pays a 2% fee: half to the protocol, half to the market creator (checked on-chain: a $5 bet sends 0.05 to each).

**Model odds.** `P(A wins) = Φ(expected lead / (σ · √time left))`: lead from the live snapshots (peak
viewers: difference of peaks so far; follower gain: difference of gains plus a capped trend), σ from how the
gap has moved. The same lead is uncertain early and decisive late.
**Peak over/under odds are fitted to real data:** from 191 channel-hours of our own per-minute Twitch readings
(67 channels) we measured how often a channel's peak reaches k× its current audience (within 1 h: 1.1× 47%,
1.25× 18%, 1.5× 10%, 2× 6%). The model reproduces these (σ = (0.09 + 0.40·ln k)·h^0.25 on log-viewers,
reflection principle), and multi-day battles add one stream per day whose peak is log-normal around 1.15× the
usual audience (±30%, an assumption we state). Tests pin the fit (`api/test/model.test.ts`).
**Head-to-head odds are backtested** on the same readings (thousands of simulated 1 h / 2 h battles between
channels live at the same time): opening spread 4%/√min of the audience, and in-running volatility × 0.5 because
a peak already reached is locked in. Re-run it: `cd api && npm run model:backtest` — prints measured vs model
for over/unders and "said X% → won Y%" calibration tables for head-to-heads. Real battles **open at the model's odds**
for their length (clamped 20–80%), so nobody gets a free 50/50.

**Who backs it.** The market creator deposits liquidity (the resolver wallet on devnet) and is the
counterparty: the LP earns fees and the losing side's stakes, and loses when bettors beat the odds.
Liquidity shrinks with `√(time left)`, limiting losses to informed traders late in the window.
After settlement the worker takes the LP's money back (pm-AMM refuses `withdrawLiquidity` once resolved, so it
calls `claimLpResiduals` + `claimWinnings`), and `/stats` shows deposited / returned / net per battle from chain.
If a battle is decided before its on-chain end (an over/under line crossed, a streamer gone live), the worker
withdraws the LP's liquidity at once, so nobody can buy the known winner; bettors' collateral stays in the vault.
The **Why pm-AMM** section on `/stats` charts the liquidity decay against a constant-liquidity AMM.

**Settlement.**
1. The worker reads the Twitch API every `SNAPSHOT_SECONDS` and stores each raw response as evidence.
2. At the end it proposes the outcome — peak viewers: highest reading per side; follower gain: last − first —
   using only readings up to 2 minutes after the end, and posts the end hash with a Memo.
3. **Ties, missing data or a late end snapshot go to review**: an admin decides
   (`POST /battles/:id/outcome`), and the reason is stored and shown.
4. After the dispute window (`DISPUTE_MINUTES`) it calls pm-AMM `resolveMarket` (idempotent: it checks the
   chain first). Winners claim from **My bets**.

**Honest limits (devnet hackathon build)**
- **No refunds:** pm-AMM markets are binary, so a reviewed tie still has to be decided YES or NO.
- **Decided early, resolved later:** pm-AMM can only resolve (and has no pause) after the market's on-chain end,
  so an over/under whose line is crossed stays unresolved until then. The house's liquidity is pulled the moment
  the result is known, so there is nothing left to trade against.
- **Betting closes at 90%:** the on-chain market (and the app) stop taking bets after 90% of the battle,
  because the result is often clear from public data by then.
- **Centralised resolver:** one key proposes and resolves; mitigated by public raw evidence, on-chain
  hashes, the dispute window and an audit trail. Roadmap: bonded optimistic resolution / multiple resolvers.
- **Oracle risk:** peak viewers can be inflated with view-bots; sampled once per minute. A channel that stays
  offline for the whole battle scores 0 peak viewers (its opponent, or Under, wins) rather than going to review.
- **Consent:** streamers don't opt in yet. The site and `/terms` say Hypewar isn't affiliated with Twitch or the
  streamers, and any battle can be taken off the site on request (`POST /battles/:id/hide`). New battles need
  10,000+ followers, which catches wrong channel names. The creator opt-in flow is shown as a **preview**.
- Devnet test tokens only — no real money.

## How it compares
- **Twitch Predictions:** inside one channel, with channel points, and the streamer picks the result.
  Hypewar battles are across two channels and settle from Twitch's own numbers, with public proof.
- **Kalshi / Polymarket:** list a few streamer markets chosen by the venue (go-live, subscriber counts, events).
  Hypewar creates head-to-heads automatically, including mid-size streamers, priced by pm-AMM.
- **CRSHMARKET:** bets on things that happen inside a stream. Hypewar settles on public metrics anyone can check.

## Path to real money
1. **Stop being the house:** move from a house-funded pool to a pot that bettors fund, where winners split it
   and the platform takes a fixed fee, so live viewers can't drain the liquidity.
2. **Streamers opt in:** they challenge each other and share the fee, which brings their audiences and settles consent.
3. **Harder-to-game metric:** average viewers over a fixed window against each channel's own 30-day average,
   with raids voiding the battle.
4. **Trust and access:** bonded resolution or several resolvers, an audit of the money program, email/card
   sign-up, and real money only where licensed.

## Built during the hackathon vs reused
- **Built (Dec 2026):** everything in `api/` (Twitch snapshotter, evidence + Memo pipeline, resolver
  worker, odds model, faucet, REST API) and all Hypewar code in `app/` (`src/hypewar`,
  `src/components/hypewar`, `src/screens/hypewar`, `src/styles/hypewar*.css`).
- **Reused:** the [pm-AMM](https://predict-pm-amm.dev) program and `@pm-amm/sdk`; the licensed **Vireo**
  design system (tokens, base components, charts) for the UI foundation.

## On-chain
| | |
|---|---|
| pm-AMM program (devnet) | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Collateral (mock USDC, 6 dp) | `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` |
| Resolver / market creator | `4a1NxgG8Vb6yP4btX7VvaXBRVz16Yw6vqycuWyYWor78` |
| Evidence | SPL Memo `hypewar:<start\|end>:<market>:a=<n>:b=<n>:sha256=<hash>` |

Verify a reading: download `/evidence/<battle>/<time>.json`, run `sha256sum`, and compare with the hash in
the Memo transaction linked on the battle page. Every other reading is listed at `https://www.hypewar.fun/api/hw/markets/<battle>/snapshots`
with its file and sha256; in a `readings-<date>.txt` file the hash is of that reading's line (without the newline).

## Architecture
```
Browser ──► Vercel (Next.js, /api/hw) ──►  API (Railway: Hono + worker)  ──►  Postgres
        │                              │
        │ wallet: bets, claims         ├─► Twitch Helix (snapshots)
        └────────────► Solana devnet ◄─┘   pm-AMM create/resolve + Memo evidence
```

The pages never call the API directly: they call `/api/hw/<path>` on the site, whose server forwards the reads
below and `POST /faucet` with a shared secret (`API_PROXY_SECRET`) and the visitor's address. While that variable is
set, the API answers only those calls, admin calls and `/health`; everyone else gets `403`. Proof files are at
`https://www.hypewar.fun/evidence/...`.

| Endpoint | |
|---|---|
| `GET /health` | API, database and worker status; resolver SOL, overdue battles and `warnings` (still 200) |
| `GET /battles`, `GET /battles/:id` | real battles, snapshots, model odds, resolution |
| `GET /stats` | traction read from Solana: battles, user bets, unique wallets, volume, claims, LP deposited/returned/net (cached 5 min; page at `/stats`) |
| `GET /prices?addrs=a,b` | on-chain prices for many markets (cached 60 s) |
| `GET /twitch/live` | live Twitch channels (cached 60 s) |
| `POST /faucet` | devnet test funds (limited per wallet / IP / day) |
| `GET /markets/:id/snapshots` | every raw reading of one battle (side, value, time, evidence path, sha256) |
| `GET /evidence/*` | raw Twitch responses |
| `POST /battles` *(admin)* | create a battle `{a, b, metric: peak_viewers\|follower_gain, minutes, liquidity}` or an over/under `{a, line, metric, minutes}` |
| `POST /battles/:id/outcome` *(admin)* | decide a battle in review `{outcome: yes\|no, reason}` |
| `POST /battles/:id/hide` *(admin)* | take a battle off the site and pull its liquidity `{reason}`; `{hidden: false}` puts it back |
| `POST /groups` *(admin)* | create a "who peaks highest" group `{logins: [3–6 channels], minutes, liquidity}` |
| `POST /groups/:pda/winner` *(admin)* | decide a group in review `{leg, reason}` |

Admin calls need the header `x-admin-token: $ADMIN_TOKEN`, e.g.
`curl -X POST $API/battles -H "x-admin-token: $ADMIN_TOKEN" -H "content-type: application/json" -d '{"a":"chan1","b":"chan2","metric":"peak_viewers","minutes":60}'`

## Run locally
```bash
cp .env.example .env          # Twitch keys, ADMIN_TOKEN
cd api && npm install && npm run wallet:new && cd ..   # resolver wallet (gitignored) + mUSDC
#   then fund it with devnet SOL: https://faucet.solana.com
docker compose watch          # db 127.0.0.1:5434, api 127.0.0.1:8787, app :3000 (hot reload)
```
Tests: `cd api && npm test` — settlement rules (peak / follower gain / over-under, ties, the 2-minute cutoff, data gaps, early line crossing), the odds model (bounds, symmetry, decay, follower gains vs totals, app/API copies identical) and how /stats classifies transactions. App tests: `cd app && npm test`. Both run on every push (GitHub Actions).

Useful scripts in `api/`: `npm run battle:create -- <loginA> <loginB> [peak_viewers|follower_gain] [minutes] [liquidity]`,
`npm run battle:create -- <loginA> --line <n> [peak_viewers|follower_gain] [minutes] [liquidity]` (over/under),
`npm run pmamm:smoke`.

## Deploy
- **API (Railway):** root `api/`, Dockerfile (prod stage), 1 replica, healthcheck `/health`, volume at
  `/app/evidence`, Postgres plugin (`DATABASE_URL`), variables from `.env.example` with
  `RESOLVER_KEYPAIR`, `TRUST_PROXY=railway`, `CORS_ORIGINS=https://hypewar.fun,https://www.hypewar.fun`,
  `API_PROXY_SECRET` (same value as on Vercel).
- **App (Vercel):** root `app/`, `NEXT_PUBLIC_API_URL` (the Railway address, used by the site's server only),
  `API_PROXY_SECRET` (server-only), `NEXT_PUBLIC_SOLANA_RPC_URL`.

Product vision and goals: [`docs/VISION.md`](docs/VISION.md). The original plan, [`docs/PLAN.md`](docs/PLAN.md), is historical — the build evolved from it.

## License
**All rights reserved** — see [`LICENSE`](LICENSE). The code is public so it can be read and judged; it may not be
used, copied, modified or deployed without written permission. The pm-AMM program and SDK keep their own licences;
the Vireo design system is used under the author's licence.
