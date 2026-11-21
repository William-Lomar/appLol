import "server-only";
import { cookies } from "next/headers";
import type { Position } from "./opgg/api";
import { MY_POSITIONS } from "./config";
import { ensureSchema, getSql } from "./db";

export type Favorites = Record<Position, number[]>;

/** Older versions kept favorites in this cookie; it is migrated to the database once. */
const LEGACY_COOKIE = "favoritos";

/** Champion ids. Used until the first save; editable in /favoritos. */
export const DEFAULT_FAVORITES: Favorites = {
  top: [],
  jungle: [],
  mid: [105, 84, 45], // Fizz, Akali, Veigar
  adc: [21, 222], // Miss Fortune, Jinx
  support: [555, 63, 99, 143, 267], // Pyke, Brand, Lux, Zyra, Nami
};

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

function owner() {
  const user = process.env.APP_USERNAME;
  if (!user) throw new Error("APP_USERNAME não está configurado.");
  return user;
}

export async function getFavorites(): Promise<Favorites> {
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`SELECT data FROM favorites WHERE username = ${owner()}`) as { data: unknown }[];
  if (rows[0]) return sanitizeFavorites(rows[0].data);

  // First run against the database: bring over favorites saved in the old cookie.
  const legacy = (await cookies()).get(LEGACY_COOKIE)?.value;
  if (legacy) {
    try {
      const migrated = sanitizeFavorites(JSON.parse(legacy));
      await saveFavoritesToDb(migrated);
      return migrated;
    } catch {
      // ignore a malformed cookie
    }
  }
  return DEFAULT_FAVORITES;
}

export async function saveFavoritesToDb(favorites: Favorites): Promise<Favorites> {
  await ensureSchema();
  const clean = sanitizeFavorites(favorites);
  const sql = getSql();
  await sql`
    INSERT INTO favorites (username, data, updated_at)
    VALUES (${owner()}, ${JSON.stringify(clean)}::jsonb, now())
    ON CONFLICT (username) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
  `;
  return clean;
}
