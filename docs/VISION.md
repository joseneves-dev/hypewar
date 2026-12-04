# Hypewar — vision and goals

**Mission:** let fans back their favourite creator in a fair, transparent way — with results settled
from official data and verifiable by anyone on Solana.

## Problem
- Streamer rivalries create huge engagement, but fans can't put real conviction behind their side
  (Twitch Predictions are points only).
- Big prediction markets list a few top-down celebrity markets: no head-to-head battles, nothing for
  mid-size creators, no role for creators themselves.
- Bets on social numbers have no easy way to prove the result.

## Primary user: fans of streamers
Casual fans who want to back their creator with a small bet ($1–25), quickly, often on mobile, often
from a link shared in chat. Everything — copy, demo, real battles — is built around this user first.

| Audience | Wants | Hypewar gives |
|---|---|---|
| **Fans** (primary) | back "their" streamer, fast and cheap | live battles, small bets, clear odds, one-tap claim |
| Creators (growth engine) | chat engagement, income | battles vs rivals, half of the 2% fee, opt-in with consent |
| Traders | an edge | model-vs-crowd odds that show when the crowd is wrong |
| Hackathon judges (now) | "could this be a real product?" | a working end-to-end loop with on-chain proof |

## Market types
Every market is a binary pm-AMM market (YES/NO), so all of these fit the same engine.

**1. Battles (head-to-head)** — who wins between two public figures by a date/time.
- Streamer vs streamer: higher peak live viewers tonight, more followers gained this week.
- Influencer / athlete vs influencer / athlete: e.g. *"Ronaldo gains more Instagram followers than
  Messi by 31 Dec"*, *"MrBeast vs another channel: more YouTube subscribers gained this month"*.

**2. Over / under (separate section)** — one subject against a line.
- A single post: *"Will this Musk post pass 50M views / 200K likes in 24h?"*, *"Will this Reddit post
  pass 10K upvotes?"*, *"Will this YouTube video pass 5M views by Friday?"*
- A single creator: *"Will streamer X peak above 80K viewers tonight?"*, *"Will X gain 50K followers
  this week?"*

**Data sources (what is realistic)**
| Source | Public metrics we can settle on | Status |
|---|---|---|
| Twitch (Helix) | live viewers, follower totals | ✅ live in production |
| YouTube Data API | video views/likes, channel subscribers (rounded to 3 significant figures) | next — free API key |
| Reddit API | post score (upvotes), comments | next — free with limits |
| X (Twitter) | post views/likes, followers | needs the paid X API |
| Instagram | followers, post likes/comments of Business/Creator accounts | later — official Graph API "Business Discovery" (needs our own IG business account + Meta app). Not scraping: blocked from server IPs, breaks Meta's terms, and settlement must be reproducible |
| TikTok | follower counts, video views | needs creator login (opt-in) or a data provider |

Twitch **subscriptions** are not public (only the broadcaster can read them), so subscription markets
need the streamer's own opt-in login.

**Who can be listed:** public figures, on their public metrics only, labelled "not affiliated";
creators who opt in get fee share and can launch markets themselves. Never private individuals.

## What makes it different
1. Head-to-head battles between creators, not yes/no on one celebrity.
2. Verifiable settlement: official Twitch API → sha256 on Solana (Memo) → pm-AMM resolve.
3. Time-aware odds: a live-data model next to the crowd's price.
4. Creators as partners (opt-in + fee share), not targets.

## Goals
**Hackathon (by Tue 8 Dec 2026) — main goal: place in the main track** (pm-AMM bounty is a bonus)
- 3+ real battles settled in production with public links — a mix of short peak-viewer battles on big
  live streamers and one 24h follower-gain battle.
- 10–30 distinct devnet wallets betting.
- A 2–3 minute video of the full loop (bet → evidence on-chain → resolve → claim).

**After the hackathon**
- North Star: weekly volume bet on battles.
- Supporting: creators opted in, battles/week, returning bettors, settlements without dispute.
- Path: over/under section → YouTube + Reddit data → real creator opt-ins → mainnet only where
  permitted → Instagram/TikTok/X via creator login or a data provider → OBS overlay so battles appear
  on stream.

## Not (for now)
- Not a casino/sportsbook: devnet test tokens only.
- No private individuals; public figures only on public metrics, labelled "not affiliated".
- No token.
