-- House repricing (src/reprice.ts): the house swaps into its own pool so a battle's price follows Hypewar's live
-- estimate instead of the opening odds. house_repriced_at / _p = the last such trade and the estimate it aimed at
-- (side A / Over), shown on the page; house_reprice_spent = mUSDC the house has paid in on this market (capped).
ALTER TABLE markets ADD COLUMN IF NOT EXISTS house_repriced_at timestamptz;
ALTER TABLE markets ADD COLUMN IF NOT EXISTS house_repriced_p double precision;
ALTER TABLE markets ADD COLUMN IF NOT EXISTS house_reprice_spent double precision NOT NULL DEFAULT 0;
