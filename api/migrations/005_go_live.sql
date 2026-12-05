-- Go-live markets: "Will X go live before <deadline>?" (one channel, no line).
ALTER TABLE markets DROP CONSTRAINT IF EXISTS markets_kind_check;
ALTER TABLE markets ADD CONSTRAINT markets_kind_check
  CHECK (kind IN ('battle', 'live_battle', 'over_under', 'milestone', 'go_live'));
