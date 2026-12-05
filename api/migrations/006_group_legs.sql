-- "Who peaks highest": each creator is a leg (a binary market) of one pm-AMM group market.
-- The group lives in rule: { type: 'group', group_pda, leg, legs: [logins] }.
ALTER TABLE markets DROP CONSTRAINT IF EXISTS markets_kind_check;
ALTER TABLE markets ADD CONSTRAINT markets_kind_check
  CHECK (kind IN ('battle', 'live_battle', 'over_under', 'milestone', 'go_live', 'group_leg'));
CREATE INDEX IF NOT EXISTS markets_group_pda ON markets ((rule->>'group_pda')) WHERE kind = 'group_leg';
