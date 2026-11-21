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

/** Creates the schema on first use (idempotent). */
export function ensureSchema() {
  if (!ready) {
    const db = getSql();
    ready = db`
      CREATE TABLE IF NOT EXISTS favorites (
        username   text PRIMARY KEY,
        data       jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `.then(() => undefined);
    ready.catch(() => {
      ready = null; // retry on the next request
    });
  }
  return ready;
}
