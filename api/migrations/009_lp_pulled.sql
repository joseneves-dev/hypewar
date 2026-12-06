-- When the house's liquidity was pulled from a market decided before its on-chain trading ended (see src/lp.ts).
ALTER TABLE resolutions ADD COLUMN IF NOT EXISTS lp_pulled_at timestamptz;
