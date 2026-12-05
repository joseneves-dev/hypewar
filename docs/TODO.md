# Hypewar — to-do until submission

Deadline: **Tue 8 Dec 2026, 21:00 Lisbon** (our target: **19:00**). Tuesday is buffer only — no new features.
Owner: **Claude** = I do it · **You** = needs you (wallet, accounts, posting, recording).

## Done ✅
- [x] Site live at https://hypewar.fun (Vercel) · API + worker + Postgres on Railway
- [x] Real Twitch battles + Over/Under, settled automatically on Solana (pm-AMM devnet)
- [x] Full loop tested with a real wallet: faucet → bet → evidence → resolve → claim
- [x] API code review fixes + public API hardening (rate limit, /prices allowlist)
- [x] My bets history (paid-out tickets kept, greyed)
- [x] 3 battles settled in production (sodapoppin vs Tfue, Ludwig vs Gotaga, HasanAbi over 32K)

## Saturday 5 Dec
- [x] **Claude** — Link previews (Open Graph / X card image + title for home and each battle)
- [x] **Claude** — `/stats` page: battles settled, wallets, volume, bets (real numbers for video + judges)
- [ ] **Claude** — Texts for posts (X, Solana/pm-AMM Discords, friends) — say "use Phantom/Solflare, not MetaMask"
- [ ] **You** — Post them; ask friends to bet (goal: 10–30 different wallets)
- [ ] **Claude** — Evening: create 2–3 new real battles when big streamers are live
- [ ] **You** — Bet on a couple of them from your wallet (phone too)

- [x] **Claude** — 100 events (50 head-to-head, 50 over/under; 1 day / 1 week / 1 month) + home filters for them
- [ ] **You** — Top up the resolver's devnet SOL at https://faucet.solana.com → `4a1NxgG8Vb6yP4btX7VvaXBRVz16Yw6vqycuWyYWor78` (≈1.2 SOL left; "Play now" stops sending SOL below 0.75)
- [x] **Claude** — Over/under + head-to-head odds calibrated on real viewer data (`npm run model:backtest`)
- [x] **Claude** — New bet types: Go-live deadline + Who peaks highest (pm-AMM group market)

## Sunday 6 Dec
- [x] **Claude** — Tests for the odds model + settlement rules (peak, follower gain, over/under, ties, crossing)
- [ ] **Claude** — Final README: links to settled battles (evidence files, Memo + resolve transactions), live URLs
- [ ] **Claude** — Evening: new battles again (keep something live for judges)
- [ ] **You** — Second push for traction (reply to people, share settled results)
- [ ] **You** — Report anything confusing on the site → Claude fixes

## Monday 7 Dec
- [ ] **Claude** — Video script + shot list (2–3 min)
- [ ] **You** — Record the video (screen + voice), upload (YouTube unlisted / Loom)
- [ ] **Claude** — Submission text (problem, solution, how pm-AMM is used, traction, roadmap)
- [ ] **Claude** — Create battles that stay live through judging (battle #5 Jynxzi vs stableronaldo ends 12 Dec 01:07 UTC → on Mon create a 7-day one ending after 15 Dec)

## Tuesday 8 Dec (by 19:00)
- [ ] **You** — Submit: repo, live site, video, description (main track + "Best use of pm-AMM" bounty)
- [ ] **Claude** — Final check: site, API health, worker running, README links

## Not before the deadline
Instagram / YouTube / X data, mainnet, new market types.

## Added Sat 5 Dec ✅
- [x] **Play now** guest wallet with automatic test funds (no wallet app)
- [x] Share my pick / Share win (X) + live Open Graph battle cards
- [x] LP liquidity recovered after settlement; LP net on /stats; "Why pm-AMM" chart
- [x] Fee split verified on-chain (1% creator + 1% protocol)
