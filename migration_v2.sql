-- Non-destructive v2 migration for production D1 (preserves existing cards!)
ALTER TABLE users ADD COLUMN looking_for TEXT NOT NULL DEFAULT 'Networking';
ALTER TABLE users ADD COLUMN discoverable INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS connection_notes (
  owner_user_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner_user_id, target_user_id)
);

CREATE INDEX IF NOT EXISTS idx_users_discoverable ON users(discoverable, last_seen DESC);
