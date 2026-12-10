-- Early decisions (peak over/under line crossed, go-live): the line watcher and the worker's tick can both see the
-- deciding reading. Whoever sets deciding_at first (conditional UPDATE while the market is open) pulls the liquidity,
-- posts the end memo and proposes; the other backs off. Cleared again if that path fails; a claim older than
-- 10 minutes counts as abandoned (process died mid-way), so the tick can retry.
ALTER TABLE markets ADD COLUMN IF NOT EXISTS deciding_at timestamptz;
