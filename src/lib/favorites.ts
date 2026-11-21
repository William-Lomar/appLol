import "server-only";
import { cookies } from "next/headers";
import type { Position } from "./opgg/api";
import { MY_POSITIONS } from "./config";

export type Favorites = Record<Position, number[]>;

export const FAVORITES_COOKIE = "favoritos";

/** Champion ids. Defaults come from recent games; editable in /favoritos. */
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
      out[pos] = [...new Set(list.filter((n): n is number => Number.isInteger(n) && n > 0))].slice(0, 12);
    }
  }
  return out;
}

export async function getFavorites(): Promise<Favorites> {
  const raw = (await cookies()).get(FAVORITES_COOKIE)?.value;
  if (!raw) return DEFAULT_FAVORITES;
  try {
    return sanitizeFavorites(JSON.parse(raw));
  } catch {
    return DEFAULT_FAVORITES;
  }
}
