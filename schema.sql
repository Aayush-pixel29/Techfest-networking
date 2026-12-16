-- IITB Techfest Private QR Network — Security-Hardened Schema (D1 / SQLite)

DROP TABLE IF EXISTS pings;
DROP TABLE IF EXISTS connections;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  pass_serial TEXT NOT NULL UNIQUE,
  session_token_hash TEXT NOT NULL UNIQUE,
  connect_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  designation TEXT NOT NULL,
  college TEXT NOT NULL DEFAULT '',
  workshop TEXT NOT NULL DEFAULT 'Full Stack Dev',
  why_here TEXT NOT NULL,
  photo_data TEXT NOT NULL DEFAULT '',
  social_url TEXT NOT NULL DEFAULT '',
  zone_id TEXT NOT NULL DEFAULT 'lhc',
  lat REAL NOT NULL DEFAULT 19.1306,
  lng REAL NOT NULL DEFAULT 72.9173,
  share_location INTEGER NOT NULL DEFAULT 1,
  last_seen INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE connections (
  connection_uid TEXT PRIMARY KEY,
  user_a TEXT NOT NULL,
  user_b TEXT NOT NULL,
  met_zone_id TEXT NOT NULL DEFAULT 'lhc',
  created_at INTEGER NOT NULL,
  UNIQUE(user_a, user_b)
);

CREATE TABLE pings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_user_id TEXT NOT NULL,
  to_user_id TEXT NOT NULL,
  message TEXT NOT NULL,
  zone_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_users_token_hash ON users(session_token_hash);
CREATE INDEX idx_users_connect_code ON users(connect_code);
CREATE INDEX idx_connections_a ON connections(user_a);
CREATE INDEX idx_connections_b ON connections(user_b);
CREATE INDEX idx_pings_to ON pings(to_user_id, created_at DESC);
