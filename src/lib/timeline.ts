import "server-only";
import { unstable_cache } from "next/cache";
import { getItems, isFinishedItem } from "./ddragon";
import { ensureSchema, getSql } from "./db";
import type { StoredMatch } from "./matches";
import { buildTimelineDigest, findRiotMatchId, hasRiotKey, type TimelineDigest } from "./riot";

/** A finished game's timeline never changes; cache the (small) digest, not the raw timeline. */
const getDigest = unstable_cache(
  async (riotMatchId: string): Promise<TimelineDigest> => {
    const items = await getItems();
    return buildTimelineDigest(riotMatchId, (id) => isFinishedItem(items, id));
  },
  ["riot-timeline-digest-v3"],
  { revalidate: 60 * 60 * 24 * 30 },
);

export type TimelineResult =
  | { ok: true; digest: TimelineDigest }
  | { ok: false; reason: "no-key" | "not-found" | "error"; message?: string };

export async function getMatchTimeline(match: StoredMatch & { riot_match_id?: string | null }): Promise<TimelineResult> {
  if (!hasRiotKey()) return { ok: false, reason: "no-key" };
  try {
    let riotId = match.riot_match_id ?? null;
    if (!riotId) {
      riotId = await findRiotMatchId(match.played_at, match.duration_s, match.champion_id);
      if (!riotId) return { ok: false, reason: "not-found" };
      await ensureSchema();
      await getSql()`UPDATE matches SET riot_match_id = ${riotId} WHERE id = ${match.id}`;
    }
    return { ok: true, digest: await getDigest(riotId) };
  } catch (e) {
    console.error("getMatchTimeline", match.id, e);
    return { ok: false, reason: "error", message: e instanceof Error ? e.message : String(e) };
  }
}
