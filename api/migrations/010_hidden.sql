-- Battles taken off the site (a wrong channel, or a streamer who asked to be removed). They still settle on-chain.
ALTER TABLE markets ADD COLUMN IF NOT EXISTS hidden_at timestamptz;
ALTER TABLE markets ADD COLUMN IF NOT EXISTS hidden_reason text;
