CREATE TABLE users (
  id            BIGSERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE accounts (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT UNIQUE REFERENCES users(id),
  type       TEXT NOT NULL CHECK (type IN ('user', 'system')),
  balance    BIGINT NOT NULL DEFAULT 0,  -- in paise
  CHECK (type = 'system' OR balance >= 0),
  CHECK ((type = 'system') = (user_id IS NULL))
);

CREATE UNIQUE INDEX one_system_account ON accounts (type) WHERE type = 'system';
INSERT INTO accounts (type) VALUES ('system');

CREATE TABLE transactions (
  id              BIGSERIAL PRIMARY KEY,
  type            TEXT NOT NULL CHECK (type IN ('topup', 'transfer')),
  initiated_by    BIGINT NOT NULL REFERENCES users(id),
  idempotency_key TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (initiated_by, idempotency_key)
);

CREATE TABLE ledger_entries (
  id             BIGSERIAL PRIMARY KEY,
  transaction_id BIGINT NOT NULL REFERENCES transactions(id),
  account_id     BIGINT NOT NULL REFERENCES accounts(id),
  amount         BIGINT NOT NULL CHECK (amount <> 0),  -- negative = debit
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ledger_by_account ON ledger_entries (account_id, id DESC);

CREATE FUNCTION block_ledger_changes() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'ledger entries are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_append_only
BEFORE UPDATE OR DELETE ON ledger_entries
FOR EACH ROW EXECUTE FUNCTION block_ledger_changes();