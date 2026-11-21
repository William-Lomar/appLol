"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { FAVORITES_COOKIE, sanitizeFavorites, type Favorites } from "@/lib/favorites";
import { requireSession } from "@/lib/session";

export async function saveFavorites(favorites: Favorites): Promise<{ ok: true }> {
  await requireSession();
  const clean = sanitizeFavorites(favorites);
  (await cookies()).set(FAVORITES_COOKIE, JSON.stringify(clean), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 400,
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
