-- Picks closed early because the result already looks decided (Hypewar's estimate ≥ 95% for one side): the house's
-- liquidity is taken out so nobody can buy the near-certain winner at a stale price. The battle still runs and
-- settles as normal. picks_closed_p = the estimate for side A (Over) at that moment, shown on the page.
ALTER TABLE markets ADD COLUMN IF NOT EXISTS picks_closed_at timestamptz;
ALTER TABLE markets ADD COLUMN IF NOT EXISTS picks_closed_p double precision;
