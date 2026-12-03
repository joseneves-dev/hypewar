# Creator Battles â€” 5-day hackathon plan (prediction markets on social metrics)

**Chosen plan** (3 Dec 2026): 3 of 3 review agents voted for this over `PLAN.md` (attention perps) â€” judge 35 vs 23/50, feasibility ~60% vs ~25% chance to ship, product/investor 25 vs 16/50.

**Three changes applied after the vote:**
1. ~~Recruiting real creators~~ â€” **dropped (no time; hackathon project only).** The opt-in flow is built and demoed with **your own Twitch/YouTube account**; demo markets use public numbers of public streamers, labelled "demo, not affiliated". Traction for the pm-AMM bounty will be low â€” main track is the focus.
2. **No custom Anchor program** â€” metadata/registry/evidence off-chain (Postgres + public JSON), evidence hash posted on-chain with a Memo transaction next to the pm-AMM resolve. Creator fee = 0 for now (designed, not built).
3. Non-opt-in markets only for the demo, on public numbers, clearly labelled â€” production would list opted-in creators only.

**Hackathon:** Solana Foundation "Perps and Prediction Markets" â€” https://hackathons.solana.com/hackathons/perps-and-prediction-markets
**Deadline:** Tue 8 Dec 2026, 4:00pm ET = **21:00 Lisbon**. Judging until 15 Dec.
**Prizes:** $50K main track (6 places) + **$1K "Best use of the pm-AMM" bounty** (pm-AMM must be core; judged mostly on traction â€” on-chain users, trades, volume).
**Judging question:** "Could this be a real product that people will actually use?"
**Rule:** only work built during the hackathon counts.

Working name: **Clash** (placeholder).

---

## 1. Pitch

> Bet on the creator economy. Clash runs prediction markets on social numbers: head-to-head battles between streamers and influencers ("who gains more followers this week?") and over/under markets ("will this video pass 10M views in 48h?"). Creators launch battles for their own fans and earn a share of the fees.

- **User:** fans of streamers/influencers who already argue about "who's bigger", and prediction-market traders (Kalshi already lists MrBeast-subscriber and YouTube-views markets; Polymarket's Elon-tweet markets do $1â€“4.7M/week).
- **Problem:** creator rivalries generate huge engagement but fans have no way to back their side; Twitch Predictions are points only; Kalshi/Polymarket list a few celebrity markets top-down, no battles, no creator involvement.
- **Why Solana:** small bets (1â€“5 USDC) need near-zero fees; pm-AMM is a Solana program; wallets (Solflare/Phantom) for fans.
- **Different from Kalshi/Polymarket/Trendle:** head-to-head battles, **creator opt-in + fee share** (creators bring their audience), small long-tail creators that big venues won't list, transparent resolution from public APIs.

### Out of scope (say so in the submission)
- Real money / mainnet â€” devnet with test USDC (betting regulation).
- Listing creators without consent beyond a small set of demo markets on public numbers (see Â§7).

---

## 2. Market types

| Type | Example | Outcome | Metric |
|---|---|---|---|
| **Battle** (A vs B) | "Who gains more Instagram followers 7â€“14 Dec: Creator A or Creator B?" | A / B | Î” metric between start and end snapshot (absolute or %, set at creation) |
| **Live battle** | "Higher peak viewers in Saturday's stream: Streamer A or B?" | A / B | max concurrent viewers during a time window (Twitch) |
| **Over/under** | "Will Creator A's next video have > 5M views 48h after upload?" | Yes / No | value at end snapshot vs threshold |
| **Milestone** | "Will Creator A reach 1M TikTok followers by 31 Dec?" | Yes / No | value at end â‰¥ threshold |

Every market stores at creation: platform, account IDs, metric, start time, end time, rule (Î” abs / Î” % / threshold), tie rule (tie â†’ refund), data source URL.

### Metrics per platform

| Platform | Metric we use | Source | Notes |
|---|---|---|---|
| **YouTube** | channel total views, video views | YouTube Data API v3 (free key) | `subscriberCount` is publicly rounded â†’ **don't use subs**; use views |
| **Instagram** | followers_count, likes/comments on a post | Meta Graph API Business Discovery (needs your own IG professional account + FB Page + Meta app) | only business/creator accounts; likes can be hidden |
| **Twitch** | live viewer_count (sampled every minute â†’ peak), follower total | Twitch Helix API (`Get Streams`, `Get Channel Followers`) â€” app/user token | best fit for "live battles"; verify follower-total scope on day 0 |
| **TikTok** | followers, video views | third-party data provider (no official API for us) | **stretch** â€” add only if the others work |

> Verify on day 0: each API returns the metric for 2 test accounts; Twitch follower total with our token; pm-AMM SDK on devnet.

---

## 3. Architecture

```
 YouTube API â”€â”
 Instagram â”€â”€â”€â”¼â”€â–º snapshotter (Node/TS, cron) â”€â”€â–º Postgres + raw JSON (evidence)
 Twitch API â”€â”€â”˜          â”‚
                         â–¼
                    resolver â”€â”€ Memo tx (evidence hash) + pm-AMM resolve â”€â”€â”
                                                                           â–¼
 web app (Next.js) â”€â”€ buy YES/NO / A/B â”€â”€â–º pm-AMM markets (Solana devnet)
   wallet: Solflare / Phantom
        â”‚
        â””â”€â”€ reads backend API: markets, creators, snapshots, evidence (Postgres + public JSON)
```

No custom on-chain program. On-chain = pm-AMM markets + Memo transactions with evidence hashes. Everything else is a Node/TS backend.

### Pricing / trading: pm-AMM
- **Use the sparkfun-labs version** (the one predict-pm-amm.dev and the bounty point to), **not** the older Mattdgn/pm-amm repo.
  - Program (devnet + mainnet): `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`
  - Devnet mock USDC: `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` (6 decimals)
  - Faucet: `POST https://pm-amm-devnet.vercel.app/api/faucet {"wallet":"<pubkey>"}` â†’ 1,000 mUSDC, 1 claim/wallet/hour
  - Builder kit: https://predict-pm-amm.dev/hackathon.md, SDK reference: https://predict-pm-amm.dev/llms.txt
- **SDK exists: `@pm-amm/sdk` v0.2.0** â€” `client.ix.*` / `send.*`: `initializeMarket({authority, marketId, endTs, name, initialPriceBps})`, `depositLiquidity`, `swap({direction: "usdcToYes" | "usdcToNo" | ...})`, `resolveMarket(market, "yes" | "no")`, `claimWinnings`, `redeemPair`. Budget drops to ~3â€“5h.
- **Burner wallets:** `useBurnerWallet()` gives each visitor 1,000 mUSDC + 0.02 SOL â†’ judges can trade without installing a wallet. Keep Solflare/Phantom as the second option.
- Binary markets fit battles (A = YES, B = NO) and over/under. Custom seed (1â€“99%) lets over/unders start at a sensible price.
- **Creator resolves** (manual, after `endTs`) â†’ our resolver key creates and resolves every market.
- **Fees: 2% on USDCâ†”YES/NO swaps, 50% to the protocol, 50% to the market creator** â†’ the creator fee share exists for free (whoever creates the market gets it).
- Gotchas from the kit: `@anchor-lang/core` is CommonJS; the browser needs a `Buffer` polyfill; only one copy of `@solana/web3.js`; `send.swap` / `send.redeemPair` take raw 6-decimal units, other `send.*` take human units; `ix.swap` needs both YES and NO token accounts (error 3012); use `pm-amm-helpers.ts` for quotes (error 6007 = stale reserves); markets must last â‰¥ 300 s.
- Initial liquidity: resolver wallet seeds each market with mUSDC from the faucet.
- This makes the project eligible for the **pm-AMM bounty** (pm-AMM is the core trading engine).
- **Fallback if pm-AMM integration blocks by Saturday noon:** simple parimutuel escrow (would need a small program â†’ reintroduces Anchor; last resort). Loses bounty eligibility, keeps main track.

### Off-chain backend (Postgres + public JSON)
| Table | Content |
|---|---|
| `markets` | pm-AMM market address, type, platform, account IDs, metric, start/end, rule, creator(s), status |
| `creators` | wallet, platform handles, verification code, verified flag, fee share (0 for now) |
| `snapshots` | market, side, value, timestamp, raw JSON path, sha256 |
| `resolutions` | start/end values, outcome, evidence hash, Memo tx signature, resolve tx signature, dispute deadline |

Public evidence: each raw API response saved as JSON, served at `/evidence/<market>/<timestamp>.json`; its sha256 is written on-chain in a Memo tx so anyone can check the file wasn't changed later.

### Resolution flow
1. At `start`: snapshotter takes value(s), saves raw JSON, posts a **Memo tx** `clash:start:<market>:<sha256>`.
2. During: periodic snapshots (hourly; every minute for live Twitch battles) â€” shown as a live race chart.
3. At `end`: snapshot â†’ Memo tx `clash:end:<market>:<outcome>:<sha256>` â†’ **dispute window** (1h in demo, 24h in production), shown in the UI. Admin can override with a reason during the window.
4. After the window â†’ resolver calls **pm-AMM resolve** â†’ winners redeem.
5. Tie or missing data (API down, account deleted/private) â†’ **refund** rule.

---

## 4. Creator opt-in (the key differentiator â€” do it for real)

1. Creator connects wallet on Clash â†’ gets a code like `clash-7F3K`.
2. Puts it in their Instagram bio / YouTube channel description / Twitch bio.
3. Backend reads the bio via API (Twitch description / YouTube channel description / Instagram `biography`) â†’ marks the creator verified (and posts a Memo tx `clash:verify:<wallet>:<platform>:<handle>`).
4. Verified creators can **launch battles** (vs another verified creator, or open challenge). **Fee share:** pm-AMM already pays 50% of its 2% swap fee to the market creator. For the hackathon our resolver wallet is the creator; production: split those fees with the verified creator(s) of the battle.
5. Verified badge in the UI; the (max 1) non-opt-in demo market marked "demo, not affiliated".

### Demo of the opt-in (no recruiting)
- Use **your own Twitch (and/or YouTube) account**: connect wallet â†’ get code â†’ put it in your bio â†’ verified on screen. That proves the flow works end to end.
- Live battles in the demo use **two public streamers who are live at the time** (picked from Twitch's top streams), marked "demo, not affiliated".
- In the video and README, say clearly: production lists opted-in creators only; demo markets exist to show the mechanics.

---

## 5. Integrity / anti-cheat (judges will ask)

| Risk | Mitigation |
|---|---|
| Creator buys followers/views to win | prefer engagement/views and **% growth** over raw followers for battles; spike detection (Î” in one hour > XÃ— normal â†’ flag + dispute); stake cap per market |
| Insider knowledge (creator knows their posting plan) | creators and linked wallets **can't trade their own markets** (enforced for registered wallets, disclosed otherwise); per-wallet position cap; short, rule-bound markets |
| Data source down / changes | refund rule; evidence hashes on-chain; multiple snapshots |
| Resolver is centralised | public raw evidence + dispute window; roadmap: bonded optimistic resolution / multiple resolvers |
| YouTube rounding | use views, never subs |

---

## 5b. Stack

| Part | Choice | Why |
|---|---|---|
| Language | **TypeScript everywhere**, Node 24, npm | you already use TS + Node (arb-scraper, oraclecanary indexer) |
| Chain client | `@pm-amm/sdk` 0.2.0 + `@solana/web3.js` ^1.98.4 (v1) + `@anchor-lang/core` ^1.0.1 + `@solana/spl-token` ^0.4.14 + `@solana/spl-memo` | exactly the SDK's peer deps; web3.js v1 only (not `@solana/kit`), one copy |
| Frontend | **Vireo template, Next.js edition** (`C:\projetos\vireo\Templates\Next`: Next.js 15.3 App Router + React 19 + Tailwind 4 + **ApexCharts**, `--ax-*` design tokens, AppLayout/Sidebar/Header/CommandPalette) + `@solana/wallet-adapter-react` (Solflare, Phantom) + pm-AMM burner wallet + `@tanstack/react-query` | licensed template, same framework as pm-AMM's reference app (React) â†’ copy their wallet/Buffer setup into Vireo |
| Backend (snapshotter + resolver + API) | **TypeScript**, Node 24 + `tsx`, **Hono** for the REST API, **Postgres 16** (`pg`), plain `fetch` for Twitch/YouTube, `setInterval` loops | one process; same pattern as your oraclecanary indexer; Postgres because you already use it (`pg` in arb-scraper/oraclecanary) and it runs in Docker anyway |
| Dev environment | **Docker Compose**: `db` (postgres:16), `backend` (node:24, `tsx watch`, source mounted), `app` (node:24, `next dev`, source mounted), named volumes for `node_modules` and Postgres data, `.env` file | same setup on any machine; one `docker compose up`; production reuses the backend Dockerfile |
| Data | Twitch Helix (app access token: `Get Streams`, `Get Users`, `Get Channel Followers`), YouTube Data API v3 (`channels.list`, `videos.list`) | official, free |
| RPC | Helius devnet (free Developer plan for a month via the hackathon) | public devnet RPC rate-limits |
| Hosting | App â†’ **Vercel**. Backend â†’ small VPS or Railway/Fly with a Dockerfile (oraclecanary has one to copy) | must stay up during judging |
| Repo layout | `app/` (Next.js), `backend/` (snapshotter, resolver, API), `shared/` (market types, constants) | |

Not needed: Anchor CLI, Rust, own program, own mint.

## 6. Web app

Vireo Next.js edition + wallet adapter (Solflare, Phantom) + burner wallet. Reuse Vireo screens:
- `src/screens/crypto` **buy-sell** â†’ trade ticket (buy A / buy B, amount, price, payout)
- `src/screens/nft` **live-auction** â†’ battle cards with countdown
- `src/screens/crypto` **exchange** / `dashboards/crypto` â†’ market page (race chart with `ApexChart`, order history)
- `src/screens/crypto` **wallet** / **transactions** â†’ portfolio + redeem
- `dashboards/*` stat groups â†’ home KPIs (volume, open battles, traders)
- `auth/*` not needed (wallet = login). Strip unused demo pages from the nav manifest.

**Licence:** full licence owned for Vireo (confirmed 3 Dec 2026) — OK to use in the public repo.

1. **Home** â€” battle cards: two avatars (verified creators only; others show name + platform icon), live race bar (current Î” for each side), odds (pm-AMM price), volume, time left.
2. **Market page** â€” race chart of both metrics over time, rules (metric, window, source, tie rule), buy A/B or Yes/No, your position, evidence links.
3. **Create battle** (verified creators) â€” pick opponent/metric/window â†’ creates pm-AMM market + meta.
4. **Creator onboarding** â€” wallet â†’ code â†’ paste in bio â†’ verify.
5. **Portfolio** â€” positions, redeem winnings.
6. **Faucet** â€” test USDC/mUSDC.
7. **Share link** per battle with OG image ("Speed vs Kai â€” who gains more this week?") for WhatsApp/X.

---

## 7. Launch markets for the demo (~6)

- **2 live Twitch battles** between public streamers (peak viewers in a 1â€“2h evening window) â€” resolve on camera; the headline of the video.
- **1â€“2 over/under** (e.g. "will streamer X pass 20k peak viewers tonight?", "will this YouTube video pass N views 48h after upload?").
- **1 battle with your own verified account** to show the opt-in badge + create-battle flow.
- All non-opt-in markets labelled "demo, not affiliated".
- At least **one market created, traded and resolved on devnet before the video is recorded** (a short test battle on Sat/Sun is fine).

---

## 8. Day-by-day schedule (Lisbon time)

### Thu 3 Dec (tonight, ~2h) â€” setup
- [ ] `git init`, monorepo: `client/` (pm-AMM TS client), `backend/` (snapshotter + resolver + API), `app/`.
- [ ] Register on hackathon site. Join pm-AMM Telegram (t.me/sparkdotfun) â€” confirm bounty rules, program ID, IDL location, resolve authority.
- [ ] API keys: Twitch app (client id/secret), YouTube Data API. (Instagram/Meta only if time â€” not needed for the Twitch-first demo.)
- [ ] Devnet wallet for admin/resolver + airdrop SOL (current Solana CLI 1.18.9 is fine for this; **no Anchor install needed**).

### Fri 4 Dec â€” pm-AMM client + data
- [ ] pm-AMM quickstart (`predict-pm-amm.dev/quickstart`), then our script with `@pm-amm/sdk`: create binary market, buy both sides, resolve, redeem â€” using faucet mUSDC.
- [ ] Snapshotter: Twitch viewers (per minute) + followers, YouTube views â†’ Postgres + raw JSON + sha256.
- [ ] Memo tx helper.
- [ ] Decide by **Sat 12:00**: pm-AMM or parimutuel fallback.
- **Done when:** a script creates a market, trades it and resolves it from a real Twitch snapshot, with a Memo evidence tx.

### Sat 5 Dec â€” resolver + backend
- [ ] Backend tables (markets, creators, snapshots, resolutions) + REST API.
- [ ] Resolver: start snapshot â†’ end snapshot â†’ Memo â†’ dispute window â†’ pm-AMM resolve; refund/tie path.
- [ ] Bio-code verification for Twitch + YouTube.
- [ ] Run a short test battle on devnet (e.g. 1h, two live Twitch channels).
- **Done when:** end-to-end on devnet: create â†’ trade â†’ auto-resolve â†’ redeem, all from the backend.

### Sun 6 Dec â€” web app
- [ ] Wallet, faucet, home cards, market page with race chart, buy/sell, portfolio/redeem.
- [ ] Create-battle + creator onboarding screens.
- [ ] Deploy app (Vercel); snapshotter/resolver on a small VPS (not the home PC).
- **Done when:** a stranger can open the URL, get test USDC, bet on a battle.

### Mon 7 Dec â€” real markets + users
- [ ] Launch the markets; verify your own account; **run the live Twitch battles in the evening** and let them resolve (record screen for the video).
- [ ] Share links with friends/communities â†’ real devnet trades (pm-AMM bounty weighs traction).
- [ ] Fix bugs.

### Tue 8 Dec â€” polish + submit (hard stop 19:00, deadline 21:00)
- [ ] README: problem, market types, resolution + evidence, anti-cheat, opt-in model, what was built during the hackathon, program IDs, pm-AMM usage, roadmap.
- [ ] 2â€“3 min video: pitch â†’ battle card â†’ creator verifies via bio code â†’ fans bet â†’ race chart live â†’ resolution with evidence â†’ winners redeem â†’ creator fee.
- [ ] Submit main track **and** pm-AMM bounty: GitHub + live URL + video. Report traction numbers (wallets, trades, volume).

### Cut list if behind (in order)
1. TikTok (never started unless everything else works).
2. Instagram (Twitch + YouTube are enough for the demo).
3. Create-battle UI (admin creates markets via script).
4. Dispute-window override UI (keep the window, override via script).
5. pm-AMM â†’ parimutuel fallback (loses bounty, keeps main track).

---

## 9. Answers for judges

| Question | Answer |
|---|---|
| Who uses it? | Fans of rival creators (betting on their side) and creators themselves (engagement + fee share). Demand proof: Kalshi MrBeast/YouTube markets, Polymarket Elon tweet markets ($1â€“4.7M/week), Twitch Predictions. |
| Why not Kalshi/Polymarket? | They list a few top-down celebrity markets; no battles, no creator involvement, no long-tail creators. |
| Can't creators cheat? | Own-market trading ban, % growth/views over followers, spike detection, stake caps, dispute window, public evidence. |
| Consent? | Opt-in via bio code; creators earn fees. Non-opt-in demo markets only on public numbers, labelled unaffiliated. |
| Is the data allowed? | YouTube/Twitch/Instagram official APIs; production needs platform agreements/licensed data â€” on roadmap. |
| Legal? | Devnet only; real launch = licensed jurisdictions / geofencing. |
| Why Solana? | 1â€“5 USDC bets need sub-cent fees; pm-AMM on Solana; fan wallets. |

## 10. Competitors
- Kalshi creator markets (MrBeast subs, Ariana Grande views) â€” regulated, top-down, no battles.
- Polymarket (Elon tweets; Kaito attention markets) â€” binary, top-down.
- Trendle â€” attention perps incl. celebrities, Monad, closed beta.
- Twitch Predictions â€” points only, within one channel.
- Failures to avoid: BitClout (no consent), friend.tech / Zora creator coins (pure speculation), Kaito InfoFi (killed by X API cutoff â†’ don't depend on one platform).

## 11. Roadmap
More platforms (TikTok, Kick, X) via licensed data â†’ bonded optimistic resolution â†’ creator tournaments/leagues â†’ in-stream overlay widget for streamers â†’ mainnet in licensed jurisdictions.

