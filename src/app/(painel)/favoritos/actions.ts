"use server";

import { revalidatePath } from "next/cache";
import { saveFavoritesToDb, type Favorites } from "@/lib/favorites";
import { requireSession } from "@/lib/session";

export async function saveFavorites(
  favorites: Favorites,
): Promise<{ ok: true; favorites: Favorites } | { ok: false; error: string }> {
  await requireSession();
  try {
    const saved = await saveFavoritesToDb(favorites);
    revalidatePath("/", "layout");
    return { ok: true, favorites: saved };
  } catch (e) {
    console.error("saveFavorites", e);
    return { ok: false, error: "Não foi possível salvar no banco de dados. Tente de novo." };
  }
}
