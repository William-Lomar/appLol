import "server-only";
import { unstable_cache } from "next/cache";
import { requireUser } from "./session";
import { getLaneMeta, type LaneMeta, type Position } from "./opgg/api";
import { RiotError, getPuuid, riotKeyTag, riotPlatform, riotRegional } from "./riot";

// ---------- Spectator (live game) ----------

type RawLiveParticipant = {
  puuid: string | null;
  teamId: number;
  championId: number;
  spell1Id: number;
  spell2Id: number;
  riotId?: string;
  bot?: boolean;
  perks?: { perkIds: number[]; perkStyle: number; perkSubStyle: number };
};

type RawLiveGame = {
  gameId: number;
  gameMode: string;
  mapId: number;
  gameQueueConfigId?: number;
  gameStartTime: number;
  gameLength: number;
  participants: RawLiveParticipant[];
  bannedChampions?: { championId: number; teamId: number; pickTurn: number }[];
};

export type RankInfo = { tier: string; division: string; lp: number; wins: number; losses: number };

export type LivePlayer = {
  puuid: string | null;
  riotId: string;
  teamId: number;
  championId: number;
  spells: [number, number];
  keystone: number | null;
  subStyle: number | null;
  position: Position | null;
  isMe: boolean;
  rank: RankInfo | null;
};

export type LiveGame = {
  gameId: number;
  queueId: number | null;
  mapId: number;
  gameMode: string;
  /** Epoch ms; 0 while still loading into the game. */
  startTime: number;
  /** Seconds since start, as reported when fetched. */
  length: number;
  teams: { teamId: number; players: LivePlayer[]; bans: number[] }[];
  me: LivePlayer | null;
};

export const QUEUE_NAME: Record<number, string> = {
  400: "Normal (escolha alternada)",
  420: "Ranqueada Solo/Duo",
  430: "Normal (às cegas)",
  440: "Ranqueada Flex",
  450: "ARAM",
  490: "Partida rápida",
  700: "Clash",
  900: "URF",
  1700: "Arena",
  1900: "URF",
};

const SMITE = 11;
const LANES: Position[] = ["top", "jungle", "mid", "adc", "support"];

/** Riot ID → PUUID for looking up someone else's game. */
const getPuuidByRiotIdForKey = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- part of the cache key
  async (gameName: string, tagLine: string, _keyTag: string): Promise<string> => {
    const a = await riotRegional<{ puuid: string }>(
      `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
    );
    return a.puuid;
  },
  ["riot-puuid-by-riot-id-v1"],
  { revalidate: 60 * 60 * 24 * 7 },
);

const getRanksForKey = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- part of the cache key
  async (puuid: string, region: string, _keyTag: string): Promise<{ solo: RankInfo | null; flex: RankInfo | null }> => {
    const entries = await riotPlatform<
      { queueType: string; tier: string; rank: string; leaguePoints: number; wins: number; losses: number }[]
    >(`/lol/league/v4/entries/by-puuid/${encodeURIComponent(puuid)}`, region);
    const pick = (q: string): RankInfo | null => {
      const e = entries.find((x) => x.queueType === q);
      return e ? { tier: e.tier, division: e.rank, lp: e.leaguePoints, wins: e.wins, losses: e.losses } : null;
    };
    return { solo: pick("RANKED_SOLO_5x5"), flex: pick("RANKED_FLEX_SR") };
  },
  ["riot-league-entries-v1"],
  { revalidate: 60 * 10 },
);

/** Current Solo/Duo and Flex ranks of a player (PUUID from our own Riot key). */
export function getRanks(puuid: string, region: string) {
  return getRanksForKey(puuid, region, riotKeyTag());
}

/**
 * Spectator doesn't say who plays which lane. We pick, per team, the assignment that best fits
 * how often each champion is played in each lane (OP.GG meta), with Smite forcing the jungler.
 */
function inferPositions(players: LivePlayer[], meta: LaneMeta | null) {
  if (players.length !== 5) return;
  const rate = (champ: number, pos: Position) => meta?.[pos].find((e) => e.id === champ)?.pickRate ?? 0;
  const score = (p: LivePlayer, pos: Position) => {
    const hasSmite = p.spells.includes(SMITE);
    if (pos === "jungle") return hasSmite ? 10 : Math.log(rate(p.championId, pos) + 1e-4) - 5;
    return (hasSmite ? -10 : 0) + Math.log(rate(p.championId, pos) + 1e-4);
  };
  let best: Position[] | null = null;
  let bestScore = -Infinity;
  const permute = (rest: Position[], acc: Position[]) => {
    if (!rest.length) {
      const s = acc.reduce((sum, pos, i) => sum + score(players[i], pos), 0);
      if (s > bestScore) {
        bestScore = s;
        best = acc;
      }
      return;
    }
    for (let i = 0; i < rest.length; i++) permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, rest[i]]);
  };
  permute(LANES, []);
  const chosen = best as Position[] | null;
  if (chosen) players.forEach((p, i) => (p.position = chosen[i]));
  players.sort((a, b) => LANES.indexOf(a.position!) - LANES.indexOf(b.position!));
}

export type LiveLookup =
  | { status: "in-game"; riotId: string; game: LiveGame }
  | { status: "not-in-game"; riotId: string }
  | { status: "not-found"; riotId: string }
  | { status: "error"; riotId: string; error: string };

/** Current game of the given Riot ID (default: the logged-in user's account). Never cached. */
export async function getLiveGame(target?: { gameName: string; tagLine: string }): Promise<LiveLookup> {
  const user = await requireUser();
  const gameName = target?.gameName ?? user.gameName;
  const tagLine = target?.tagLine ?? user.tagLine;
  const riotId = `${gameName}#${tagLine}`;
  try {
    const puuid = target ? await getPuuidByRiotIdForKey(gameName, tagLine, riotKeyTag()) : await getPuuid();
    let raw: RawLiveGame;
    try {
      raw = await riotPlatform<RawLiveGame>(`/lol/spectator/v5/active-games/by-summoner/${encodeURIComponent(puuid)}`, user.region);
    } catch (e) {
      if (e instanceof RiotError && e.status === 404) return { status: "not-in-game", riotId };
      throw e;
    }

    const queueId = raw.gameQueueConfigId ?? null;
    const flex = queueId === 440;
    const players: LivePlayer[] = raw.participants.map((p) => ({
      puuid: p.puuid,
      riotId: p.riotId ?? (p.bot ? "Bot" : "Jogador"),
      teamId: p.teamId,
      championId: p.championId,
      spells: [p.spell1Id, p.spell2Id],
      keystone: p.perks?.perkIds?.[0] ?? null,
      subStyle: p.perks?.perkSubStyle ?? null,
      position: null,
      isMe: p.puuid === puuid,
      rank: null,
    }));

    const [meta] = await Promise.all([
      raw.mapId === 11 ? getLaneMeta().catch(() => null) : Promise.resolve(null),
      // Ranks are a nice extra: a failure (rate limit) just leaves them blank.
      Promise.all(
        players.map(async (p) => {
          if (!p.puuid) return;
          const r = await getRanksForKey(p.puuid, user.region, riotKeyTag()).catch(() => null);
          p.rank = (flex ? r?.flex : r?.solo) ?? (flex ? r?.solo : r?.flex) ?? null;
        }),
      ),
    ]);

    const teamIds = [...new Set(players.map((p) => p.teamId))].sort();
    const teams = teamIds.map((teamId) => {
      const list = players.filter((p) => p.teamId === teamId);
      if (raw.mapId === 11) inferPositions(list, meta);
      return {
        teamId,
        players: list,
        bans: (raw.bannedChampions ?? [])
          .filter((b) => b.teamId === teamId)
          .sort((a, b) => a.pickTurn - b.pickTurn)
          .map((b) => b.championId),
      };
    });

    return {
      status: "in-game",
      riotId,
      game: {
        gameId: raw.gameId,
        queueId,
        mapId: raw.mapId,
        gameMode: raw.gameMode,
        startTime: raw.gameStartTime,
        length: raw.gameLength,
        teams,
        me: players.find((p) => p.isMe) ?? null,
      },
    };
  } catch (e) {
    if (e instanceof RiotError && e.status === 404) return { status: "not-found", riotId };
    return { status: "error", riotId, error: e instanceof Error ? e.message : String(e) };
  }
}
