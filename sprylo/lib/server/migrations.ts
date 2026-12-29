/** Append new arrays; never edit one that has shipped. Must be valid in SQLite and Postgres. */
export const MIGRATIONS: string[][] = [
  [
    `CREATE TABLE IF NOT EXISTS drafts (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      status TEXT NOT NULL,
      launch TEXT,
      variant INTEGER NOT NULL DEFAULT 0,
      token_slug TEXT,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS drafts_session_idx ON drafts (session_id, updated_at)`,
    `CREATE TABLE IF NOT EXISTS tokens (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      draft_id TEXT UNIQUE,
      name TEXT NOT NULL,
      ticker TEXT NOT NULL,
      tagline TEXT NOT NULL,
      story TEXT NOT NULL,
      category TEXT NOT NULL,
      traits TEXT NOT NULL,
      personality TEXT NOT NULL,
      avatar_description TEXT NOT NULL,
      greeting TEXT NOT NULL,
      suggestions TEXT NOT NULL,
      sprite TEXT NOT NULL,
      avatar_source TEXT NOT NULL,
      address TEXT NOT NULL UNIQUE,
      is_example INTEGER NOT NULL DEFAULT 0,
      featured INTEGER NOT NULL DEFAULT 0,
      hidden INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS tokens_created_idx ON tokens (created_at)`,
    `CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      draft_id TEXT,
      token_id TEXT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at BIGINT NOT NULL,
      seq INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS chat_draft_idx ON chat_messages (draft_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS chat_token_idx ON chat_messages (token_id, session_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      window_start BIGINT NOT NULL,
      count INTEGER NOT NULL
    )`,
  ],
  [
    `CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      token_id TEXT NOT NULL,
      session_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT NOT NULL,
      closed INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS reports_token_idx ON reports (token_id, closed)`,
    `CREATE TABLE IF NOT EXISTS draft_moves (
      key_hash TEXT PRIMARY KEY,
      draft_id TEXT NOT NULL,
      expires_at BIGINT NOT NULL
    )`,
  ],
  // The wallet that proved it launched the token. Empty for examples.
  [`ALTER TABLE tokens ADD COLUMN owner TEXT`],
];
