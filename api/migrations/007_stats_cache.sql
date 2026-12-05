-- /stats indexer state, kept across restarts (it used to re-read every transaction after each deploy).
-- Every signature seen on one of our markets; read_at is null until the transaction has been read.
CREATE TABLE IF NOT EXISTS stats_tx (
  sig         text NOT NULL,
  market_pda  text NOT NULL,
  signer      text,
  d           double precision NOT NULL DEFAULT 0, -- signer's mUSDC change
  d_res       double precision NOT NULL DEFAULT 0, -- resolver's (LP) mUSDC change
  block_time  bigint NOT NULL DEFAULT 0,
  read_at     timestamptz,
  PRIMARY KEY (sig, market_pda) -- one transaction can touch several markets (e.g. a group resolve)
);
CREATE INDEX IF NOT EXISTS stats_tx_market ON stats_tx (market_pda);
CREATE INDEX IF NOT EXISTS stats_tx_unread ON stats_tx (sig) WHERE read_at IS NULL;

-- Per market: newest signature listed (cursor for the next listing), hash of the market + vault accounts
-- when it was last listed (unchanged hash = nothing happened = no listing needed), last full re-listing.
CREATE TABLE IF NOT EXISTS stats_market (
  market_pda  text PRIMARY KEY,
  newest_sig  text,
  state_hash  text,
  swept_at    timestamptz
);
