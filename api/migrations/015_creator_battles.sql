-- Creator battles (src/creatorBattles.ts): anyone can open a battle by backing its pool with their own mUSDC. The house
-- is still the market's authority (it settles from Twitch data); the creator is the liquidity provider.
-- creator = the creator's wallet (null for the house's own battles); creator_liquidity = mUSDC they put in;
-- opening_p / suggested_p = the opening YES price they chose and the one Hypewar suggested (0–1).
ALTER TABLE markets ADD COLUMN IF NOT EXISTS creator text;
ALTER TABLE markets ADD COLUMN IF NOT EXISTS creator_liquidity double precision;
ALTER TABLE markets ADD COLUMN IF NOT EXISTS opening_p double precision;
ALTER TABLE markets ADD COLUMN IF NOT EXISTS suggested_p double precision;
CREATE INDEX IF NOT EXISTS markets_creator_idx ON markets (creator) WHERE creator IS NOT NULL;

-- Every request to open one, recorded before the house signs anything (it pays the accounts' rent), so the per-network
-- limit holds even for requests whose transaction is never sent.
CREATE TABLE IF NOT EXISTS creator_attempts (
  id         bigserial PRIMARY KEY,
  wallet     text NOT NULL,
  ip         text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS creator_attempts_created_idx ON creator_attempts (created_at);
