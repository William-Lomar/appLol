import "server-only";
import { unstable_cache } from "next/cache";
import { getItems, isFinishedItem } from "./ddragon";
import { ensureSchema, getSql } from "./db";
import type { StoredMatch } from "./matches";
import { requireUser } from "./session";
import { buildTimelineDigest, findRiotMatchId, getPuuid, hasRiotKey, type TimelineDigest } from "./riot";

/** A finished game's timeline never changes; cache the (small) digest, not the raw timeline. */
const getDigest = unstable_cache(
  // The digest is told apart per player ("me"), so the PUUID is part of the cache key.
  async (riotMatchId: string, puuid: string): Promise<TimelineDigest> => {
    const items = await getItems();
    return buildTimelineDigest(riotMatchId, puuid, (id) =>
      items[id] ? { finished: isFinishedItem(items, id), cost: items[id].total, consumable: items[id].consumable } : undefined,
    );
  },
  ["riot-timeline-digest-v8"],
  { revalidate: 60 * 60 * 24 * 30 },
);

export type TimelineResult =
  | { ok: true; digest: TimelineDigest }
  | { ok: false; reason: "no-key" | "not-found" | "error"; message?: string };

/** The Riot id (BR1_…) of a stored match, found once and saved on the row. */
export async function resolveRiotMatchId(match: StoredMatch): Promise<string | null> {
  if (match.riot_match_id) return match.riot_match_id;
  // The match page asks for it from two sections at once: search only once.
  const { username } = await requireUser();
  const key = `${username}:${match.id}`;
  let pending = searching.get(key);
  if (!pending) {
    pending = (async () => {
      const riotId = await findRiotMatchId(match.played_at, match.duration_s, match.champion_id);
      if (riotId) {
        await ensureSchema();
        await getSql()`UPDATE matches SET riot_match_id = ${riotId} WHERE username = ${username} AND id = ${match.id}`;
      }
      return riotId;
    })().finally(() => searching.delete(key));
    searching.set(key, pending);
  }
  const riotId = await pending;
  if (riotId) match.riot_match_id = riotId;
  return riotId;
}

const searching = new Map<string, Promise<string | null>>();

export async function getMatchTimeline(match: StoredMatch): Promise<TimelineResult> {
  if (!hasRiotKey()) return { ok: false, reason: "no-key" };
  try {
    const riotId = await resolveRiotMatchId(match);
    if (!riotId) return { ok: false, reason: "not-found" };
    return { ok: true, digest: await getDigest(riotId, await getPuuid()) };
  } catch (e) {
    console.error("getMatchTimeline", match.id, e);
    return { ok: false, reason: "error", message: e instanceof Error ? e.message : String(e) };
  }
}
