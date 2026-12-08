import "server-only";
import { requireUser } from "./session";
import { getRanks, type RankInfo } from "./live";
import type { StoredMatch } from "./matches";
import { averageRank } from "./rank";
import { getPuuid, getRiotMatchInfo, hasRiotKey, type RiotParticipant } from "./riot";
import { resolveRiotMatchId } from "./timeline";

export type MatchPlayer = RiotParticipant & {
  isMe: boolean;
  /** Current ranks (the Riot API has no rank history), null when unranked or not loaded. */
  solo: RankInfo | null;
  flex: RankInfo | null;
};

export type MatchPlayers = {
  teams: { teamId: number; win: boolean; players: MatchPlayer[] }[];
  /** Average of the current ranks of everyone in the game, per queue. */
  avgSolo: ReturnType<typeof averageRank>;
  avgFlex: ReturnType<typeof averageRank>;
  /** Players whose rank lookup failed (rate limit), so the averages may be partial. */
  failed: number;
};

export type MatchPlayersResult =
  | { ok: true; data: MatchPlayers }
  | { ok: false; reason: "no-key" | "not-found" | "error"; message?: string };

const ORDER = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

export async function getMatchPlayers(match: StoredMatch): Promise<MatchPlayersResult> {
  if (!hasRiotKey()) return { ok: false, reason: "no-key" };
  try {
    const riotId = await resolveRiotMatchId(match);
    if (!riotId) return { ok: false, reason: "not-found" };
    const [info, myPuuid, user] = await Promise.all([getRiotMatchInfo(riotId), getPuuid(), requireUser()]);

    let failed = 0;
    const players: MatchPlayer[] = await Promise.all(
      info.participants.map(async (p) => {
        const r = await getRanks(p.puuid, user.region).catch((e) => {
          console.error("getMatchPlayers rank", e);
          failed++;
          return null;
        });
        return { ...p, isMe: p.puuid === myPuuid, solo: r?.solo ?? null, flex: r?.flex ?? null };
      }),
    );

    const pos = (p: MatchPlayer) => {
      const i = ORDER.indexOf(p.teamPosition);
      return i < 0 ? 99 : i;
    };
    const teamIds = [...new Set(players.map((p) => p.teamId))].sort();
    const me = players.find((p) => p.isMe);
    // My team first.
    if (me) teamIds.sort((a, b) => (a === me.teamId ? -1 : b === me.teamId ? 1 : 0));
    const teams = teamIds.map((teamId) => {
      const list = players.filter((p) => p.teamId === teamId).sort((a, b) => pos(a) - pos(b));
      return { teamId, win: list[0]?.win ?? false, players: list };
    });

    return {
      ok: true,
      data: {
        teams,
        avgSolo: averageRank(players.filter((p) => p.solo).map((p) => ({ tier: p.solo!.tier, division: p.solo!.division }))),
        avgFlex: averageRank(players.filter((p) => p.flex).map((p) => ({ tier: p.flex!.tier, division: p.flex!.division }))),
        failed,
      },
    };
  } catch (e) {
    console.error("getMatchPlayers", match.id, e);
    return { ok: false, reason: "error", message: e instanceof Error ? e.message : String(e) };
  }
}
