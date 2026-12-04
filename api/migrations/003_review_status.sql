-- 'review': battle ended with a tie, missing data or a late end snapshot — an admin decides the outcome.
ALTER TABLE markets DROP CONSTRAINT IF EXISTS markets_status_check;
ALTER TABLE markets ADD CONSTRAINT markets_status_check
  CHECK (status IN ('draft', 'open', 'closed', 'proposed', 'review', 'resolved', 'refunded'));
