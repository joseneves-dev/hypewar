-- Creators who opted in (bio-code verification)
CREATE TABLE creators (
  id            bigserial PRIMARY KEY,
  wallet        text NOT NULL UNIQUE,
  verify_code   text NOT NULL UNIQUE,
  twitch_login  text,
  youtube_channel_id text,
  instagram_username text,
  verified_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- One row per pm-AMM market
CREATE TABLE markets (
  id            bigserial PRIMARY KEY,
  market_pda    text UNIQUE,                -- pm-AMM market address (null until created on-chain)
  kind          text NOT NULL CHECK (kind IN ('battle', 'live_battle', 'over_under', 'milestone')),
  title         text NOT NULL,
  platform      text NOT NULL CHECK (platform IN ('twitch', 'youtube', 'instagram', 'tiktok')),
  metric        text NOT NULL,              -- e.g. peak_viewers, follower_gain, video_views
  side_a        jsonb NOT NULL,             -- { account, displayName } -> YES
  side_b        jsonb,                      -- battles only -> NO
  rule          jsonb NOT NULL,             -- { type: 'delta_abs'|'delta_pct'|'peak'|'threshold', threshold? }
  start_ts      timestamptz NOT NULL,
  end_ts        timestamptz NOT NULL,
  affiliated    boolean NOT NULL DEFAULT false, -- true only if all creators opted in
  status        text NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft', 'open', 'closed', 'proposed', 'resolved', 'refunded')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE market_creators (
  market_id     bigint NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
  creator_id    bigint NOT NULL REFERENCES creators(id),
  PRIMARY KEY (market_id, creator_id)
);

-- Raw metric readings (evidence)
CREATE TABLE snapshots (
  id            bigserial PRIMARY KEY,
  market_id     bigint NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
  side          text NOT NULL CHECK (side IN ('a', 'b')),
  value         numeric NOT NULL,
  taken_at      timestamptz NOT NULL DEFAULT now(),
  raw_path      text NOT NULL,              -- served at /evidence/...
  sha256        text NOT NULL,
  memo_sig      text                        -- Memo tx signature (start/end snapshots only)
);
CREATE INDEX snapshots_market_time ON snapshots (market_id, taken_at);

CREATE TABLE resolutions (
  market_id     bigint PRIMARY KEY REFERENCES markets(id) ON DELETE CASCADE,
  value_a_start numeric, value_a_end numeric,
  value_b_start numeric, value_b_end numeric,
  outcome       text NOT NULL CHECK (outcome IN ('yes', 'no', 'refund')),
  evidence_sha256 text NOT NULL,
  memo_sig      text,
  resolve_sig   text,
  proposed_at   timestamptz NOT NULL DEFAULT now(),
  dispute_until timestamptz NOT NULL,
  finalized_at  timestamptz,
  override_reason text
);
