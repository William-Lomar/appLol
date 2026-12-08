import "server-only";
import { requireUser } from "./session";
import type { Position } from "./opgg/api";
import { MY_POSITIONS } from "./config";
import { ensureSchema, getSql } from "./db";

export type Favorites = Record<Position, number[]>;

/** A user with nothing saved yet starts with no favorites (editable in /favoritos). */
export const DEFAULT_FAVORITES: Favorites = { top: [], jungle: [], mid: [], adc: [], support: [] };

export function sanitizeFavorites(input: unknown): Favorites {
  const out: Favorites = { top: [], jungle: [], mid: [], adc: [], support: [] };
  if (!input || typeof input !== "object") return out;
  for (const pos of MY_POSITIONS) {
    const list = (input as Record<string, unknown>)[pos];
    if (Array.isArray(list)) {
      out[pos] = [...new Set(list.filter((n): n is number => Number.isInteger(n) && n > 0))].slice(0, 20);
    }
  }
  return out;
}

async function owner() {
  return (await requireUser()).username;
}

export async function getFavorites(): Promise<Favorites> {
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`SELECT data FROM favorites WHERE username = ${await owner()}`) as { data: unknown }[];
  return rows[0] ? sanitizeFavorites(rows[0].data) : DEFAULT_FAVORITES;
}

export async function saveFavoritesToDb(favorites: Favorites): Promise<Favorites> {
  await ensureSchema();
  const clean = sanitizeFavorites(favorites);
  const sql = getSql();
  await sql`
    INSERT INTO favorites (username, data, updated_at)
    VALUES (${await owner()}, ${JSON.stringify(clean)}::jsonb, now())
    ON CONFLICT (username) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
  `;
  return clean;
}
