import pg from "pg";

export type Db = pg.Pool;

export function connect(url: string): Db {
  return new pg.Pool({ connectionString: url, max: 10 });
}

/**
 * Schema. Privacy notes:
 *  - `envelopes` and `statuses` hold ciphertext only, keyed by random handles. There is no wallet column.
 *  - `matcher_state` is encrypted with a key only the matcher holds.
 *  - `batches` holds matcher-signed settlement payloads. Those orders become public on-chain within seconds.
 *  - `history_blobs` is client-encrypted; the id is derived from a wallet signature and is unlinkable without it.
 *  - Indexer tables contain only public on-chain data.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS envelopes (
  id BIGSERIAL PRIMARY KEY,
  handle TEXT UNIQUE NOT NULL,
  enc TEXT NOT NULL,
  ct TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS statuses (
  handle TEXT NOT NULL,
  seq INT NOT NULL,
  enc TEXT NOT NULL,
  ct TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (handle, seq)
);
CREATE TABLE IF NOT EXISTS matcher_state (
  handle TEXT PRIMARY KEY,
  blob TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS matcher_cursor (
  id INT PRIMARY KEY DEFAULT 1,
  last_envelope_id BIGINT NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS batches (
  market_id TEXT NOT NULL,
  batch_id BIGINT NOT NULL,
  status TEXT NOT NULL,            -- signed | submitted | confirmed | failed
  payload TEXT NOT NULL,
  matcher_sig TEXT NOT NULL,
  deadline BIGINT NOT NULL,
  tx_hash TEXT,
  block_number BIGINT,
  error TEXT,
  error_name TEXT,
  error_args TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (market_id, batch_id)
);
CREATE TABLE IF NOT EXISTS history_blobs (
  history_id TEXT PRIMARY KEY,
  blob TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS otc_rooms (
  room_id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS otc_messages (
  room_id TEXT NOT NULL REFERENCES otc_rooms(room_id) ON DELETE CASCADE,
  seq SERIAL,
  enc TEXT NOT NULL,
  ct TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, seq)
);
CREATE TABLE IF NOT EXISTS chain_batches (
  chain_id INT NOT NULL,
  market_id TEXT NOT NULL,
  batch_id BIGINT NOT NULL,
  price_x18 NUMERIC NOT NULL,
  base_volume NUMERIC NOT NULL,
  fills INT NOT NULL,
  tx_hash TEXT NOT NULL,
  block_number BIGINT NOT NULL,
  block_time TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (chain_id, market_id, batch_id)
);
CREATE TABLE IF NOT EXISTS chain_fills (
  chain_id INT NOT NULL,
  tx_hash TEXT NOT NULL,
  log_index INT NOT NULL,
  order_hash TEXT NOT NULL,
  sell_filled NUMERIC NOT NULL,
  buy_filled NUMERIC NOT NULL,
  fee NUMERIC NOT NULL,
  block_number BIGINT NOT NULL,
  PRIMARY KEY (chain_id, tx_hash, log_index)
);
CREATE TABLE IF NOT EXISTS chain_otc (
  chain_id INT NOT NULL,
  tx_hash TEXT NOT NULL,
  log_index INT NOT NULL,
  block_number BIGINT NOT NULL,
  block_time TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (chain_id, tx_hash, log_index)
);
CREATE TABLE IF NOT EXISTS chain_vault (
  chain_id INT NOT NULL,
  tx_hash TEXT NOT NULL,
  log_index INT NOT NULL,
  kind TEXT NOT NULL,
  token TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  block_number BIGINT NOT NULL,
  block_time TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (chain_id, tx_hash, log_index)
);
CREATE TABLE IF NOT EXISTS indexer_checkpoint (
  chain_id INT PRIMARY KEY,
  last_block BIGINT NOT NULL
);
`;

export async function migrate(db: Db) {
  await db.query(SCHEMA);
}
