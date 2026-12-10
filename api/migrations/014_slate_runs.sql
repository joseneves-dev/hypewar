-- Daily slate (src/slate.ts, AUTO_SLATE=1): one row per UTC day, inserted before anything is created, so a restart or
-- a second instance never creates the day's slate twice.
CREATE TABLE IF NOT EXISTS slate_runs (
  day          date PRIMARY KEY,
  started_at   timestamptz NOT NULL DEFAULT now(),
  finished_at  timestamptz,
  created_ids  bigint[] NOT NULL DEFAULT '{}',
  note         text
);
