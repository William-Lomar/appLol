"use server";

import { updateTag } from "next/cache";
import { OPGG_MATCHES_TAG, OPGG_PROFILE_TAG } from "@/lib/opgg/api";
import { requireSession } from "@/lib/session";

/**
 * Drops the cached OP.GG profile and match list so the page re-renders with fresh data
 * (new games are then saved to the database by syncMatches, as on any load).
 */
export async function refreshDashboard(): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireSession();
  try {
    updateTag(OPGG_PROFILE_TAG);
    updateTag(OPGG_MATCHES_TAG);
    return { ok: true };
  } catch (e) {
    console.error("refreshDashboard", e);
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
