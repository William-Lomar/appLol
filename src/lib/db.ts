import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let sql: NeonQueryFunction<false, false> | null = null;
let ready: Promise<void> | null = null;

/** Lazily created so `next build` works without DATABASE_URL. */
export function getSql() {
  if (!sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não está configurada.");
    sql = neon(url);
  }
  return sql;
}

const SCHEMA = [
  // Users are inserted by hand (no sign-up screen yet): see scripts/usuario.mjs.
  `CREATE TABLE IF NOT EXISTS users (
     username        text PRIMARY KEY,
     password_hash   text NOT NULL,
     riot_game_name  text NOT NULL,
     riot_tag_line   text NOT NULL,
     riot_region     text NOT NULL DEFAULT 'BR',
     created_at      timestamptz NOT NULL DEFAULT now()
   )`,
  // API tokens for the MCP endpoint (npm run usuario -- token). Only the SHA-256 is kept.
  `CREATE TABLE IF NOT EXISTS api_tokens (
     id            serial PRIMARY KEY,
     username      text NOT NULL REFERENCES users (username) ON DELETE CASCADE,
     name          text NOT NULL,
     token_hash    text NOT NULL UNIQUE,
     created_at    timestamptz NOT NULL DEFAULT now(),
     last_used_at  timestamptz,
     revoked_at    timestamptz
   )`,
  // What the AI knows about the player across conversations (src/lib/memory.ts).
  `CREATE TABLE IF NOT EXISTS player_memory (
     id          serial PRIMARY KEY,
     username    text NOT NULL REFERENCES users (username) ON DELETE CASCADE,
     categoria   text NOT NULL,
     texto       text NOT NULL,
     created_at  timestamptz NOT NULL DEFAULT now(),
     updated_at  timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS player_memory_user_idx ON player_memory (username)`,
  // AI chat conversations (src/lib/chats.ts): one per user and scope ("global" or "partida:<id>").
  `CREATE TABLE IF NOT EXISTS chats (
     username    text NOT NULL REFERENCES users (username) ON DELETE CASCADE,
     scope       text NOT NULL,
     messages    jsonb NOT NULL DEFAULT '[]',
     updated_at  timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (username, scope)
   )`,
  `CREATE TABLE IF NOT EXISTS favorites (
     username   text PRIMARY KEY,
     data       jsonb NOT NULL,
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS matches (
     id                  text PRIMARY KEY,
     username            text NOT NULL,
     played_at           timestamptz NOT NULL,
     game_type           text NOT NULL,
     duration_s          integer NOT NULL,
     champion_id         integer NOT NULL,
     champion_name       text NOT NULL,
     position            text,
     result              text NOT NULL,
     kills               integer NOT NULL,
     deaths              integer NOT NULL,
     assists             integer NOT NULL,
     cs                  integer NOT NULL,
     damage              integer NOT NULL,
     gold                integer,
     wards_placed        integer,
     op_score_rank       integer,
     items               integer[] NOT NULL DEFAULT '{}',
     items_names         text[] NOT NULL DEFAULT '{}',
     analise             text,
     analise_updated_at  timestamptz,
     created_at          timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS matches_user_played_idx ON matches (username, played_at DESC)`,
  `ALTER TABLE matches ADD COLUMN IF NOT EXISTS op_score real`,
  // OP.GG-style tag: 'MVP' (best OP Score of the winning team) or 'ACE' (best of the losing team).
  `ALTER TABLE matches ADD COLUMN IF NOT EXISTS badge text`,
  `ALTER TABLE matches ADD COLUMN IF NOT EXISTS badge_checked_at timestamptz`,
  // Riot match id (e.g. BR1_123), found from the game end time and duration.
  `ALTER TABLE matches ADD COLUMN IF NOT EXISTS riot_match_id text`,
  // Average rank of the 10 players (OP.GG), e.g. BRONZE / 2.
  `ALTER TABLE matches ADD COLUMN IF NOT EXISTS avg_tier text`,
  `ALTER TABLE matches ADD COLUMN IF NOT EXISTS avg_division integer`,
  // Two users can play the same game: a match row is unique per user, not globally.
  `DO $$ BEGIN
     IF (SELECT count(*) FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
         WHERE c.relname = 'matches' AND i.indisprimary AND i.indnkeyatts = 1) > 0 THEN
       ALTER TABLE matches DROP CONSTRAINT matches_pkey;
       ALTER TABLE matches ADD PRIMARY KEY (username, id);
     END IF;
   END $$`,
];

/** Creates the schema on first use (idempotent). */
export function ensureSchema() {
  if (!ready) {
    const db = getSql();
    ready = (async () => {
      for (const stmt of SCHEMA) await db.query(stmt);
    })();
    ready.catch(() => {
      ready = null; // retry on the next request
    });
  }
  return ready;
}
