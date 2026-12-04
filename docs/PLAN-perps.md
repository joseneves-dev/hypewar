> **Historical planning document** (3 Dec 2026). The build evolved from it — see the README for what Hypewar does today.

# Attention Perps — 5-day hackathon plan

**Hackathon:** Solana Foundation "Perps and Prediction Markets" — https://hackathons.solana.com/hackathons/perps-and-prediction-markets
**Deadline:** Tue 8 Dec 2026, 4:00pm ET = **21:00 Lisbon**. Judging until 15 Dec.
**Prize:** $50K main track, 6 places ($9.9K → $7.1K).
**Judging question:** "Could this be a real product that people will actually use?" — real user/problem, working end-to-end demo, why Solana, execution.
**Rule:** only work built during the hackathon counts. Start a fresh repo; first commit today.

Working name: **Clout** (placeholder — rename freely).

---

## 1. Pitch

> Go long or short on a person's attention. Clout turns public social data from Instagram, TikTok and YouTube into a live index for public figures, and lets you trade it with up to 3x leverage on Solana.

- **User:** crypto-native traders and fans who already bet on culture (Polymarket "mentions" markets, Kaito/Polymarket attention markets, Zora trends) but want a continuous, leveraged instrument instead of yes/no markets that expire.
- **Problem:** attention is the most traded thing online, but there is no simple way to take a position on *a person*. Existing products cover crypto projects (Noise), topics (Zora), yes/no markets (Kaito × Polymarket), or are closed beta (Trendle). No leveraged perps on individuals on Solana.
- **Why Solana:** hourly oracle updates, funding and liquidations need many cheap, fast transactions; USDC native; wallets (Solflare, Phantom) already have users.

### What's out of scope (say so in the submission)
- Real money / mainnet — devnet with test USDC only (perps on people are a derivative; needs legal work).
- Private individuals — public figures only, from a curated list.
- Events about health, death, crime — the index measures attention, it is never framed as betting on someone's wellbeing.

---

## 2. Architecture

```
 Instagram (Meta API) ───┐
 TikTok (data provider) ─┤
 YouTube Data API ───────┼─► indexer (Node/TS or Python) ──► oracle tx (hourly) ─┐
                         │       computes attention index                     │
                         │                                                    ▼
                         │                                   ┌──────── Solana devnet ────────┐
                         │                                   │  clout program (Anchor)       │
                         │                                   │   Market (per person)         │
                         │                                   │   Pool (USDC vault, LP side)  │
  keeper (Node) ─────────┼── liquidate / funding crank ────► │   Position (per trader/market)│
                         │                                   └───────────────────────────────┘
                         │                                                    ▲
 web app (Next.js) ──────┴── read index history (API) + send trades ──────────┘
   wallet: Solflare / Phantom
```

Components:
1. **Indexer + oracle publisher** — off-chain, computes the index, writes it on-chain hourly.
2. **Anchor program** — markets, pool, positions, funding, liquidation.
3. **Keeper** — liquidations and funding updates (can be the same process as the oracle publisher).
4. **Web app** — person list, chart, long/short ticket, positions, faucet.

---

## 3. The attention index (the core of the product)

### Data sources (Instagram, TikTok, YouTube)

| Platform | How to get the data | What we read | Cost / access | Catches |
|---|---|---|---|---|
| **YouTube** | YouTube Data API v3: `channels.list` (statistics) + `playlistItems.list` (uploads) + `videos.list` (statistics) | channel total views, views/likes/comments of recent videos | free API key, 10k quota units/day (20 people hourly ≈ 1–2k units/day) | `subscriberCount` is publicly rounded — don't use it; use views |
| **Instagram** | Meta Graph API **Business Discovery**: `GET /{your-ig-id}?fields=business_discovery.username(<handle>){followers_count,media_count,media.limit(25){timestamp,like_count,comments_count,view_count}}` | followers, likes/comments/views on recent posts | free; needs **your own** Instagram professional (business/creator) account linked to a Facebook Page + a Meta developer app + token. Dev mode is enough for our own backend | only works for business/creator accounts (most celebrities are); not age-gated accounts; `like_count` missing if the person hides likes → fall back to comments/views; rate limits per hour |
| **TikTok** | No official option for us: Research API is for approved academic researchers; Display API only returns data of users who log in to our app. Options: **(a) third-party data provider** (e.g. an Apify TikTok profile actor or similar, pay per result) or **(b) own scraper** of public profile pages | followers, total likes, views of recent videos | (a) small paid cost, needs a provider account; (b) free but fragile and may break TikTok's terms | decide on day 0 — see open decisions |

> Verify on day 0/1: Business Discovery works with your token on 2–3 celebrity handles; TikTok provider returns recent-video views; YouTube quota per call.

### What "attention" means (per platform)
Follower counts move too slowly and are easy to buy. The index uses **engagement on recent content** plus follower growth:

```
eng_p(t)   = Σ (views + 10·comments + 2·likes) on posts published in the last 7 days, platform p
growth_p(t)= followers_p(t) − followers_p(t − 24h)
score_p(t) = 0.8 · eng_p(t) / eng_p_baseline + 0.2 · growth_p(t) / growth_p_baseline
raw(t)     = Σ_p w_p · score_p(t)      # w_p = share of the person's audience on p (e.g. by follower count), so a YouTuber isn't judged on Instagram
smooth(t)  = EMA_24h(raw)              # damps bot spikes and single-hour noise
index(t)   = clamp(100 · smooth(t), 10, 2000)   # 100 = normal attention for this person
```
- Normalising by each person's own baseline makes everyone start near 100, so Ronaldo and a smaller creator are both tradeable.
- The 24h EMA + cap per update makes front-running the oracle much less profitable.

### History / baseline (important: no free history for these platforms)
The APIs give *current* numbers, not history. Solution:
- **Backfill from recent posts:** each platform returns recent posts with their publish date and current stats → rebuild an approximate 30-day engagement series from day 0 (good enough for the baseline and the charts).
- **Start collecting hourly snapshots tonight** (cron job), so by the demo there are ~4–5 days of real hourly data.
- Be honest in the README: pre-launch history is reconstructed.

### Manipulation defences (put these in the README — judges will ask)
- Three platforms, weighted: faking one isn't enough.
- Engagement weighted towards comments/views on recent posts, not raw followers (cheapest to buy).
- EMA smoothing + cap on index change per update (max ±25% per hour).
- Open-interest cap per market (small markets can't be pumped for big payouts).
- Roadmap: bot-detection signals (engagement/follower ratio anomalies), more sources (X, Google Trends).

### Launch list (~20 public figures present on all 3 platforms)
Footballers (Ronaldo, Messi, Mbappé, Yamal), musicians (Taylor Swift, Bad Bunny), creators (MrBeast, IShowSpeed, Khaby Lame), plus 2–3 Portuguese names. Prefer people active on all 3 platforms; check each Instagram account is business/creator type. Store as JSON config: `{ id, displayName, instagram, tiktok, youtubeChannelId }`.

---

## 4. Perp design (oracle-priced pool, like Jupiter Perps/GMX — not an order book)

Traders trade against a **USDC liquidity pool**. Price = oracle index. Simplest design that works in 5 days.

| Parameter | v1 value |
|---|---|
| Collateral | devnet test USDC (own mint + faucet) |
| Max leverage | 3x |
| Contract size | notional in USDC; PnL = size × (exit − entry) / entry |
| Open / close fee | 0.1% of notional → pool |
| Price impact / spread | 0.2% each side (reduces oracle front-running) |
| Funding | skew-based: hourly rate = k × (OI_long − OI_short) / (OI_long + OI_short); majority side pays minority; k = 0.01%/h |
| Maintenance margin | 10% of notional |
| Liquidation | keeper closes when equity < maintenance; 1% fee to keeper, rest to pool |
| OI cap | per market, e.g. 50k USDC per side |
| Oracle staleness | trading blocked if index older than 2h |
| Max index move per update | ±25% |

### Accounts (Anchor)
- `Config` — admin, oracle authority, USDC mint, global params.
- `Pool` — USDC vault (PDA token account), total LP deposits.
- `Market` (PDA per person id) — index value, last update ts, OI long/short, cumulative funding index, params.
- `Position` (PDA per trader × market × side) — size, collateral, entry price, entry funding index.

### Instructions
| Ix | Who | What |
|---|---|---|
| `init_config`, `init_pool`, `create_market` | admin | setup |
| `deposit_lp` / `withdraw_lp` | anyone | seed pool (demo: admin seeds 1M test USDC) |
| `update_index` | oracle authority | set index (+ checks: cap per move, monotonic ts); also updates funding |
| `open_position` | trader | deposit collateral, side, size; checks leverage, OI cap, staleness |
| `add_collateral` / `close_position` | trader | settle PnL + funding vs pool |
| `liquidate` | anyone (keeper) | if equity < maintenance |
| `faucet` | anyone | mint test USDC (rate-limited per wallet) |

Tests (anchor test / TS): open long → index up → close with profit; short; funding accrual; liquidation; stale oracle rejection; leverage cap; OI cap.

---

## 5. Web app

Next.js + `@solana/wallet-adapter` (Solflare + Phantom), Tailwind, a chart lib (lightweight-charts or Recharts).

Screens:
1. **Markets** — grid of people: profile photo, index, 24h change, sparkline, funding rate, OI long/short.
2. **Person page** — 90-day + hourly chart, "why it moved" (the posts/videos that drove the spike, with links), split by platform, trade ticket (long/short, collateral, leverage slider 1–3x, est. liquidation price, fees).
3. **Portfolio** — open positions, PnL, funding paid, close button.
4. **Faucet** button — get 1,000 test USDC.
5. **About / risk** — how the index works, defences, devnet-only notice.

Nice to have: share card per position ("I'm long MrBeast 3x") as a plain link with OG image.

---

## 6. Day-by-day schedule

Lisbon time. Each day ends with something that runs.

### Thu 3 Dec (tonight, ~2h) — setup
- [ ] `git init` repo here, monorepo: `programs/clout`, `indexer/`, `keeper/`, `app/`.
- [ ] WSL Ubuntu: upgrade Solana CLI (currently 1.18.9 → current Agave release), install Anchor via `avm` (Anchor is not installed). Confirm `anchor init` + `anchor build` works.
- [ ] Register on the hackathon site. Ask in the hackathon channel: is it OK that index data comes from Instagram/TikTok/YouTube?
- [ ] Write `people.json` (20 names + Instagram/TikTok handles + YouTube channel IDs).
- [ ] YouTube Data API key (Google Cloud console).
- [ ] Meta: Instagram professional account → link to a Facebook Page → Meta developer app → long-lived token. Test Business Discovery on 2 handles.
- [ ] Decide TikTok source (provider vs own scraper) and test on 2 handles.
- [ ] Start an hourly snapshot cron (raw JSON to disk) — history starts accumulating tonight.

### Fri 4 Dec — index
- [ ] Collectors for YouTube, Instagram, TikTok → SQLite (one table of snapshots per platform).
- [ ] Backfill ~30 days of engagement from recent posts (publish date + current stats).
- [ ] Implement index formula; plot all 20 to sanity-check (spikes, baselines, missing likes).
- [ ] Tiny HTTP API: `/markets`, `/history/:id`.
- **Done when:** a chart of 20 indices updating hourly on your machine.

### Sat 5 Dec — Anchor program
- [ ] Config, Pool, Market, Position accounts; init/create_market; faucet mint.
- [ ] `update_index` with caps + staleness.
- [ ] `open_position`, `close_position` with PnL, fees, leverage + OI checks.
- [ ] Tests for these.
- **Done when:** `anchor test` passes for open → index move → close with correct PnL.

### Sun 6 Dec — funding, liquidation, devnet, keeper
- [ ] Funding index (skew-based) + accrual on close.
- [ ] `liquidate` + tests.
- [ ] Deploy to devnet; create 20 markets; seed pool.
- [ ] Oracle publisher posts index hourly to devnet; keeper loop for liquidations.
- **Done when:** devnet has live markets with hourly on-chain index updates, running unattended.

### Mon 7 Dec — web app
- [ ] Wallet connect, faucet, markets grid, person page with chart.
- [ ] Trade ticket → open/close positions; portfolio page.
- [ ] Deploy app (Vercel); oracle/keeper on an always-on box (your PC or a small VPS).
- **Done when:** a stranger can open the URL, get test USDC, go long someone, and see PnL.

### Tue 8 Dec — polish + submit (hard stop 19:00, deadline 21:00)
- [ ] Fix bugs from a full run-through on a fresh wallet.
- [ ] README: problem, how the index works, manipulation defences, risk params, what was built during the hackathon, devnet program ID, roadmap.
- [ ] 2–3 min demo video: pitch (20s) → markets → a real attention spike from the last days → open long → index updates on-chain → PnL → liquidation of a test position → roadmap.
- [ ] Submit: GitHub + live demo URL + video. Edits allowed until close.

### Cut list if behind (in this order)
1. TikTok source if access is a problem (YouTube + Instagram only; say TikTok is next).
2. LP deposits by others (admin-seeded pool only).
3. Share cards.
4. Skew funding → fixed hourly borrow fee.
5. Hourly updates → every 6h + manual "simulate update" button for the demo (be honest about it in the video).

---

## 7. Risks and answers for judges

| Question | Answer |
|---|---|
| Can't people fake attention? | 3 platforms weighted, engagement on recent posts over raw followers, 24h EMA, ±25%/h cap, OI caps. Buying enough views/comments across 3 platforms for a celebrity-sized account costs more than a capped market pays. |
| Are you allowed to use this data? | YouTube and Instagram via official APIs. TikTok via [provider / scraper — fill in]; production would need a licensed data partner. |
| Can't traders front-run the oracle with public data? | EMA makes each update small; spread + fees > expected edge; roadmap: commit-reveal or Switchboard custom feed. |
| Who's the counterparty? | The USDC pool (LPs earn fees + trader losses, take trader profits). OI caps limit pool risk. |
| Legal? | Devnet only. Real launch needs derivatives licensing / geofencing; public figures only; no health/death framing. |
| Why not just yes/no markets? | Continuous exposure, no expiry, leverage, one market per person instead of hundreds of one-off questions. |
| Centralised oracle? | Yes for v1 (signed by one key, all inputs public and reproducible). Roadmap: Switchboard On-Demand custom feed / multiple publishers. |

## 8. Competitors to mention
- Noise — attention perps on crypto projects, Kaito oracle.
- Trendle — attention-index perps, closed beta.
- Kaito × Polymarket attention markets — yes/no, not perps.
- Zora attention markets on Solana — topics/trends, no leverage.
Clout = **leveraged perps on individual public figures, on Solana, with a transparent, reproducible index.**

## 9. Open decisions (day 0)
1. **TikTok source:** paid third-party provider (reliable, small cost, needs an account) or own scraper of public profiles (free, fragile, may break TikTok's terms).
2. **Instagram account:** which professional account + Facebook Page to use for the Meta app.
3. **Name** (Clout is a placeholder).

## 10. Roadmap (for the submission)
More sources (X, Google Trends, Wikipedia, Twitch) → licensed data partners → decentralised oracle → LP vault open to all → baskets ("Premier League strikers", "AI CEOs") → mainnet in licensed jurisdictions.
