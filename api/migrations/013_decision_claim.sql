-- Early decisions (peak over/under line crossed, go-live): the line watcher and the worker's tick can both see the
-- deciding reading. The decision itself is claimed with a session advisory lock on a dedicated connection
-- (src/decisionClaim.ts), which Postgres frees if the process dies; deciding_at is only a marker of who is deciding.
ALTER TABLE markets ADD COLUMN IF NOT EXISTS deciding_at timestamptz;
