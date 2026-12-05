-- After settlement the worker claims the LP's residuals + winnings back to the resolver wallet (once).
ALTER TABLE resolutions ADD COLUMN IF NOT EXISTS lp_recovered_at timestamptz;
