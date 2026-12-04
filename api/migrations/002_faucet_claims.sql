-- Faucet claims (rate limits survive restarts)
CREATE TABLE faucet_claims (
  id          bigserial PRIMARY KEY,
  wallet      text NOT NULL,
  ip          text,
  musdc       boolean NOT NULL DEFAULT false,
  sol         boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX faucet_claims_wallet ON faucet_claims (wallet, created_at);
CREATE INDEX faucet_claims_ip ON faucet_claims (ip, created_at);
CREATE INDEX faucet_claims_time ON faucet_claims (created_at);
