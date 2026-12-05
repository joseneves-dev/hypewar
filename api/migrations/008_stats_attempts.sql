-- /stats: count failed reads per signature. A signature that can't be read (always times out, or listed at
-- "confirmed" on a fork that was dropped) is retried a few times, then left out — it used to block every
-- unread transaction behind it and keep the indexer in "partial" mode forever.
ALTER TABLE stats_tx ADD COLUMN IF NOT EXISTS attempts int NOT NULL DEFAULT 0;
