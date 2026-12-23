-- GateKeep MCP — Cloudflare D1 Initial Schema
-- Zero-bloat, indexed for minimal row reads on Workers Free tier.

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'default',
  email TEXT,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'indie', 'team')),
  monthly_gate_limit INTEGER NOT NULL DEFAULT 100,
  retention_days INTEGER NOT NULL DEFAULT 7,
  gates_used INTEGER NOT NULL DEFAULT 0,
  billing_month TEXT NOT NULL,
  webhook_type TEXT CHECK (webhook_type IN ('slack', 'discord', 'telegram', 'generic') OR webhook_type IS NULL),
  webhook_url TEXT,
  telegram_bot_token TEXT,
  telegram_chat_id TEXT,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  api_key_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  summary TEXT NOT NULL,
  action TEXT NOT NULL,
  risk_level TEXT NOT NULL CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  amount_usd REAL,
  metadata_json TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  approver TEXT,
  comment TEXT,
  audit_hash TEXT NOT NULL,
  webhook_status TEXT NOT NULL DEFAULT 'none',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  decided_at INTEGER,
  FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_approvals_key_created
  ON approvals(api_key_id, created_at DESC);

CREATE TABLE IF NOT EXISTS idempotency_locks (
  api_key_id TEXT NOT NULL,
  lock_key TEXT NOT NULL,
  owner_hint TEXT,
  token TEXT NOT NULL,
  result_summary TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (api_key_id, lock_key),
  FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_locks_expires
  ON idempotency_locks(expires_at);

CREATE TABLE IF NOT EXISTS budgets (
  api_key_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  period_key TEXT NOT NULL,
  spent REAL NOT NULL DEFAULT 0,
  limit_value REAL NOT NULL,
  last_tx TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (api_key_id, scope, period_key),
  FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  api_key_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  ref_id TEXT,
  summary TEXT NOT NULL,
  actor TEXT,
  audit_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_audit_key_created
  ON audit_logs(api_key_id, created_at DESC);

CREATE TABLE IF NOT EXISTS waitlist (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('indie', 'team')),
  api_key_prefix TEXT,
  note TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_waitlist_email
  ON waitlist(email);
