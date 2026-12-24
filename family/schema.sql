-- Sukkerstorm familie-rangliste: tabeller til Cloudflare D1
-- Kopiér hele filen ind i D1-konsollen og tryk Execute. Den kan køres flere gange uden at slette noget.

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  admin_token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  stars INTEGER NOT NULL DEFAULT 0,
  week_key TEXT NOT NULL,
  week_base INTEGER NOT NULL DEFAULT 0,
  week_stars INTEGER NOT NULL DEFAULT 0,
  token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_families_code_hash ON families(code_hash);
CREATE INDEX IF NOT EXISTS idx_players_family_id ON players(family_id);
