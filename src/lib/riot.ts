import "server-only";
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { requireUser } from "./session";

/** BR accounts and matches live in the "americas" routing region. */
const HOST = "https://americas.api.riotgames.com";
const MONTH = 60 * 60 * 24 * 30;

export class RiotError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Riot encrypts PUUIDs per API key, so anything holding a PUUID is cached per key.
 * Only a short hash of the key goes into cache keys.
 */
function keyTag() {
  return createHash("sha256").update(process.env.RIOT_KEY ?? "").digest("hex").slice(0, 10);
}

/** Platform-routed endpoints (spectator, league) live on the region's own host, e.g. br1. */
const PLATFORM: Record<string, string> = {
  BR: "br1", NA: "na1", EUW: "euw1", EUNE: "eun1", LAN: "la1", LAS: "la2", OCE: "oc1",
  KR: "kr", JP: "jp1", TR: "tr1", RU: "ru", ME: "me1", SG: "sg2", TW: "tw2", VN: "vn2",
};

export function riotPlatform<T>(path: string, region: string): Promise<T> {
  const platform = PLATFORM[region.toUpperCase()] ?? "br1";
  return riot<T>(path, 0, `https://${platform}.api.riotgames.com`);
}

export function riotRegional<T>(path: string): Promise<T> {
  return riot<T>(path);
}

export { keyTag as riotKeyTag };

export function hasRiotKey() {
  return !!process.env.RIOT_KEY;
}

async function riot<T>(path: string, attempt = 0, host = HOST): Promise<T> {
  const key = process.env.RIOT_KEY;
  if (!key) throw new RiotError("RIOT_KEY não está configurada.", 0);
  const res = await fetch(`${host}${path}`, {
    headers: { "X-Riot-Token": key },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 429 && attempt < 2) {
    const wait = Number(res.headers.get("retry-after") ?? "2");
    await new Promise((r) => setTimeout(r, Math.min(wait, 10) * 1000));
    return riot<T>(path, attempt + 1, host);
  }
  if (!res.ok) {
    const hint =
      res.status === 401 || res.status === 403
        ? "chave da Riot inválida ou expirada (chaves de desenvolvimento valem 24 h)"
        : `HTTP ${res.status}`;
    throw new RiotError(`Riot API: ${hint}`, res.status);
  }
  return (await res.json()) as T;
}

const getPuuidForKey = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- part of the cache key
  async (gameName: string, tagLine: string, _keyTag: string): Promise<string> => {
    const a = await riot<{ puuid: string }>(
      `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
    );
    return a.puuid;
  },
  ["riot-puuid-v3"],
  { revalidate: MONTH },
);

/** PUUID of the logged-in user's Riot account. */
export async function getPuuid() {
  const user = await requireUser();
  return getPuuidForKey(user.gameName, user.tagLine, keyTag());
}

// ---------- Match (only the fields we use) ----------

export type RiotParticipant = {
  participantId: number;
  puuid: string;
  teamId: number;
  championId: number;
  championName: string;
  teamPosition: string;
  riotIdGameName: string;
  riotIdTagline: string;
  win: boolean;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  damage: number;
  gold: number;
  champLevel: number;
  items: number[];
};

type RawParticipant = Omit<RiotParticipant, "cs" | "damage" | "gold" | "items"> & {
  totalMinionsKilled: number;
  neutralMinionsKilled: number;
  totalDamageDealtToChampions: number;
  goldEarned: number;
  item0: number;
  item1: number;
  item2: number;
  item3: number;
  item4: number;
  item5: number;
  item6: number;
};

export type RiotMatchInfo = {
  matchId: string;
  gameCreation: number;
  gameDuration: number;
  queueId: number;
  participants: RiotParticipant[];
};

const getRiotMatchInfoForKey = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- part of the cache key
  async (matchId: string, _keyTag: string): Promise<RiotMatchInfo> => {
    const m = await riot<{ metadata: { matchId: string }; info: Omit<RiotMatchInfo, "participants"> & { participants: RawParticipant[] } }>(
      `/lol/match/v5/matches/${matchId}`,
    );
    return {
      matchId: m.metadata.matchId,
      gameCreation: m.info.gameCreation,
      gameDuration: m.info.gameDuration,
      queueId: m.info.queueId,
      participants: m.info.participants.map((p) => ({
        participantId: p.participantId,
        puuid: p.puuid,
        teamId: p.teamId,
        championId: p.championId,
        championName: p.championName,
        teamPosition: p.teamPosition,
        riotIdGameName: p.riotIdGameName,
        riotIdTagline: p.riotIdTagline,
        win: p.win,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        cs: p.totalMinionsKilled + p.neutralMinionsKilled,
        damage: p.totalDamageDealtToChampions,
        gold: p.goldEarned,
        champLevel: p.champLevel,
        items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6],
      })),
    };
  },
  ["riot-match-info-v3"],
  { revalidate: MONTH },
);

export function getRiotMatchInfo(matchId: string) {
  return getRiotMatchInfoForKey(matchId, keyTag());
}

/**
 * OP.GG's created_at is the game's END (Riot gameCreation + gameDuration), so we search
 * a window before it and confirm by duration and champion.
 */
export async function findRiotMatchId(endedAt: string, durationS: number, championId: number) {
  const puuid = await getPuuid();
  const endMs = new Date(endedAt).getTime();
  const end = Math.floor(endMs / 1000);
  // Riot's time filter is loose, so search a wide window and confirm each candidate.
  const ids = await riot<string[]>(
    `/lol/match/v5/matches/by-puuid/${puuid}/ids?startTime=${end - durationS - 3600}&endTime=${end + 3600}&count=20`,
  );
  for (const id of ids) {
    const info = await getRiotMatchInfo(id);
    const me = info.participants.find((p) => p.puuid === puuid);
    const riotEnd = info.gameCreation + info.gameDuration * 1000;
    if (
      me?.championId === championId &&
      Math.abs(info.gameDuration - durationS) <= 3 &&
      Math.abs(riotEnd - endMs) < 5 * 60 * 1000
    ) {
      return id;
    }
  }
  return null;
}

// ---------- Timeline digest ----------

type Frame = {
  timestamp: number;
  participantFrames: Record<
    string,
    {
      participantId: number;
      totalGold: number;
      currentGold: number;
      level: number;
      xp: number;
      minionsKilled: number;
      jungleMinionsKilled: number;
      position?: { x: number; y: number };
    }
  >;
  events: TimelineEvent[];
};

type TimelineEvent = {
  type: string;
  timestamp: number;
  participantId?: number;
  killerId?: number;
  victimId?: number;
  assistingParticipantIds?: number[];
  position?: { x: number; y: number };
  itemId?: number;
  level?: number;
  beforeId?: number;
  afterId?: number;
  monsterType?: string;
  monsterSubType?: string;
  killerTeamId?: number;
  teamId?: number;
  buildingType?: string;
  towerType?: string;
  laneType?: string;
  bounty?: number;
  shutdownBounty?: number;
};

export type DigestPlayer = { id: number; champion: string; championId: number; team: number; position: string };

/** One player's state at the moment of a death. */
export type DeathSnapshot = {
  id: number;
  level: number;
  /** Gold earned so far (interpolated between the minute frames). */
  gold: number;
  /** Gold value of everything in the inventory (components included). */
  itemGold: number;
  /** Unspent gold (estimated from the last minute frame, gold earned and purchases since). */
  pocket: number;
  /** Finished items held, in purchase order. */
  items: number[];
  /** Part of the lane matchup (false: only joined the kill). */
  inLane: boolean;
};

/** What the digest needs to know about an item. */
export type ItemMeta = { finished: boolean; cost: number; consumable: boolean };

export type TimelineDigest = {
  matchId: string;
  durationS: number;
  me: DigestPlayer;
  laneOpponent: DigestPlayer | null;
  players: DigestPlayer[];
  /** One entry per minute. */
  minutes: {
    minute: number;
    teamGoldDiff: number; // my team − enemy team
    myGold: number;
    oppGold: number | null;
    myCs: number;
    oppCs: number | null;
    myLevel: number;
    oppLevel: number | null;
  }[];
  myDeaths: {
    t: number; // seconds
    /** Participant ids (see `players`) of the killer and the assisters. */
    killerId: number | null;
    assisterIds: number[];
    /** Map coordinates (0–~14900, origin at the blue base corner). */
    x: number | null;
    y: number | null;
    killer: string | null;
    killerPosition: string | null;
    assisters: string[];
    zone: string;
    gank: boolean;
    shutdown: number;
    /** Lane players (you, your lane partner, their duo) and anyone in the kill: levels and items. */
    lane: DeathSnapshot[];
  }[];
  myKills: { t: number; victimId: number; victim: string; solo: boolean }[];
  /** Completed items (legendaries and boots) in purchase order. */
  items: { t: number; itemId: number }[];
  objectives: { t: number; team: "nós" | "eles"; kind: string; detail: string }[];
  firstBlood: {
    t: number;
    team: "nós" | "eles";
    byMe: boolean;
    onMe: boolean;
    killer: string | null;
    victim: string | null;
  } | null;
  /** Every champion kill of the game (both teams), in order. */
  kills: {
    t: number;
    /** Team of the killer. */
    team: "nós" | "eles";
    killer: string | null;
    victim: string | null;
    assisters: string[];
    zone: string;
  }[];
};

/** Rough Summoner's Rift zone from map coordinates (0–14820, blue base bottom-left). */
function zoneOf(pos: { x: number; y: number } | undefined, myTeam: number): string {
  if (!pos) return "desconhecido";
  const { x, y } = pos;
  if (x < 4200 && y < 4200) return myTeam === 100 ? "base aliada" : "base inimiga";
  if (x > 10600 && y > 10600) return myTeam === 200 ? "base aliada" : "base inimiga";
  if (y < 2600 || x > 12200) return "rota inferior";
  if (x < 2600 || y > 12200) return "rota superior";
  if (Math.abs(x - y) < 1400) return "rota do meio";
  if (Math.abs(x + y - 14800) < 1500) return "rio";
  const blueSide = x + y < 14800;
  const ownSide = (blueSide && myTeam === 100) || (!blueSide && myTeam === 200);
  return ownSide ? "selva aliada" : "selva inimiga";
}

const POS_LABEL: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "ADC",
  UTILITY: "Suporte",
};

const MONSTER_LABEL: Record<string, string> = {
  DRAGON: "Dragão",
  BARON_NASHOR: "Barão",
  RIFTHERALD: "Arauto",
  HORDE: "Vastilarva",
  ATAKHAN: "Atakhan",
};

const DRAGON_LABEL: Record<string, string> = {
  FIRE_DRAGON: "Infernal",
  WATER_DRAGON: "Oceano",
  EARTH_DRAGON: "Montanha",
  AIR_DRAGON: "Nuvem",
  HEXTECH_DRAGON: "Hextec",
  CHEMTECH_DRAGON: "Quimtec",
  ELDER_DRAGON: "Ancião",
};

export async function buildTimelineDigest(
  matchId: string,
  puuid: string,
  itemMeta: (id: number) => ItemMeta | undefined,
): Promise<TimelineDigest> {
  const isCompletedItem = (id: number) => !!itemMeta(id)?.finished;
  const info = await getRiotMatchInfo(matchId);
  const tl = await riot<{ info: { frames: Frame[] } }>(`/lol/match/v5/matches/${matchId}/timeline`);

  const players: DigestPlayer[] = info.participants.map((p) => ({
    id: p.participantId,
    champion: p.championName,
    championId: p.championId,
    team: p.teamId,
    position: p.teamPosition,
  }));
  const byId = new Map(players.map((p) => [p.id, p]));
  const meRaw = info.participants.find((p) => p.puuid === puuid);
  if (!meRaw) throw new Error("Jogador não encontrado nesta partida.");
  const me = byId.get(meRaw.participantId)!;
  const laneOpponent =
    players.find((p) => p.team !== me.team && p.position === me.position && me.position !== "") ?? null;
  const enemyJungler = players.find((p) => p.team !== me.team && p.position === "JUNGLE");
  const side = (team: number | undefined): "nós" | "eles" => (team === me.team ? "nós" : "eles");
  const label = (id: number | undefined) => (id ? (byId.get(id)?.champion ?? null) : null);
  /** "Thresh (Suporte)": champion and role, for the full kill list. */
  const who = (id: number | undefined) => {
    const p = id ? byId.get(id) : undefined;
    if (!p) return null;
    const pos = POS_LABEL[p.position];
    return pos ? `${p.champion} (${pos})` : p.champion;
  };

  const minutes: TimelineDigest["minutes"] = tl.info.frames.map((f) => {
    let diff = 0;
    for (const pf of Object.values(f.participantFrames)) {
      diff += byId.get(pf.participantId)?.team === me.team ? pf.totalGold : -pf.totalGold;
    }
    const mine = f.participantFrames[String(me.id)];
    const opp = laneOpponent ? f.participantFrames[String(laneOpponent.id)] : undefined;
    return {
      minute: Math.round(f.timestamp / 60000),
      teamGoldDiff: diff,
      myGold: mine.totalGold,
      oppGold: opp?.totalGold ?? null,
      myCs: mine.minionsKilled + mine.jungleMinionsKilled,
      oppCs: opp ? opp.minionsKilled + opp.jungleMinionsKilled : null,
      myLevel: mine.level,
      oppLevel: opp?.level ?? null,
    };
  });

  // Bot lane is a 2v2: count the lane partner on both sides.
  const duo = (team: number, pos: string) =>
    players.filter(
      (p) =>
        p.team === team &&
        (p.position === pos || (pos === "BOTTOM" && p.position === "UTILITY") || (pos === "UTILITY" && p.position === "BOTTOM")),
    );
  const laneIds = [
    ...duo(me.team, me.position).map((p) => p.id),
    ...(me.position ? duo(me.team === 100 ? 200 : 100, me.position).map((p) => p.id) : []),
  ];
  if (!laneIds.includes(me.id)) laneIds.unshift(me.id);

  // Inventory and level of every player, replayed event by event.
  const inventory = new Map<number, number[]>(players.map((p) => [p.id, []]));
  const level = new Map<number, number>(players.map((p) => [p.id, 1]));
  const removeItem = (pid: number, itemId: number) => {
    const inv = inventory.get(pid);
    const i = inv ? inv.lastIndexOf(itemId) : -1;
    if (inv && i >= 0) inv.splice(i, 1);
  };
  const goldAt = (pid: number, ms: number) => {
    const frames = tl.info.frames;
    let i = frames.findIndex((f) => f.timestamp > ms);
    if (i < 0) i = frames.length;
    const a = frames[Math.max(0, i - 1)];
    const b = frames[i];
    const ga = a.participantFrames[String(pid)]?.totalGold ?? 0;
    if (!b) return ga;
    const gb = b.participantFrames[String(pid)]?.totalGold ?? ga;
    const k = (ms - a.timestamp) / Math.max(1, b.timestamp - a.timestamp);
    return Math.round(ga + (gb - ga) * Math.min(1, Math.max(0, k)));
  };
  // Everything bought, consumables included: what was spent since the last frame.
  const spentValue = (pid: number) =>
    (inventory.get(pid) ?? []).reduce((sum, id) => sum + (itemMeta(id)?.cost ?? 0), 0);
  const base = new Map<number, { current: number; total: number; spent: number }>();
  const snapshot = (pid: number, ms: number): DeathSnapshot => {
    const inv = inventory.get(pid) ?? [];
    const gold = goldAt(pid, ms);
    const b = base.get(pid);
    return {
      id: pid,
      level: level.get(pid) ?? 1,
      gold,
      pocket: b ? Math.max(0, Math.round(b.current + (gold - b.total) - (spentValue(pid) - b.spent))) : 0,
      itemGold: inv.reduce((sum, id) => {
        const m = itemMeta(id);
        return sum + (m && !m.consumable ? m.cost : 0);
      }, 0),
      items: inv.filter((id) => isCompletedItem(id)),
      inLane: laneIds.includes(pid),
    };
  };

  const myDeaths: TimelineDigest["myDeaths"] = [];
  const myKills: TimelineDigest["myKills"] = [];
  const purchases: { t: number; itemId: number }[] = [];
  const objectives: TimelineDigest["objectives"] = [];
  let firstBlood: TimelineDigest["firstBlood"] = null;
  const kills: TimelineDigest["kills"] = [];

  for (const f of tl.info.frames) {
    // A frame's events happened before its timestamp; its gold numbers are the state after them.
    for (const e of f.events) {
      const t = Math.round(e.timestamp / 1000);
      const pid = e.participantId;
      if (pid && inventory.has(pid)) {
        if (e.type === "ITEM_PURCHASED" && e.itemId) inventory.get(pid)!.push(e.itemId);
        else if ((e.type === "ITEM_SOLD" || e.type === "ITEM_DESTROYED") && e.itemId) removeItem(pid, e.itemId);
        else if (e.type === "ITEM_UNDO") {
          if (e.beforeId) removeItem(pid, e.beforeId);
          if (e.afterId) inventory.get(pid)!.push(e.afterId);
        } else if (e.type === "LEVEL_UP" && e.level) level.set(pid, e.level);
      }
      if (e.type === "CHAMPION_KILL") {
        const killerTeam = e.killerId ? byId.get(e.killerId)?.team : e.victimId ? (byId.get(e.victimId)!.team === 100 ? 200 : 100) : undefined;
        if (!firstBlood && e.killerId) {
          firstBlood = {
            t,
            team: side(killerTeam),
            byMe: e.killerId === me.id,
            onMe: e.victimId === me.id,
            killer: who(e.killerId),
            victim: who(e.victimId),
          };
        }
        kills.push({
          t,
          team: side(killerTeam),
          // killerId 0 = executed by a tower/minion/monster.
          killer: who(e.killerId) ?? (e.killerId === 0 ? "execução (torre/tropa/monstro)" : null),
          victim: who(e.victimId),
          assisters: (e.assistingParticipantIds ?? []).map((id) => who(id)).filter((c): c is string => !!c),
          zone: zoneOf(e.position, me.team),
        });
        if (e.victimId === me.id) {
          const assisters = (e.assistingParticipantIds ?? []).map((id) => label(id)).filter((c): c is string => !!c);
          const involved = [e.killerId, ...(e.assistingParticipantIds ?? [])];
          myDeaths.push({
            t,
            killerId: e.killerId && byId.has(e.killerId) ? e.killerId : null,
            assisterIds: (e.assistingParticipantIds ?? []).filter((id) => byId.has(id)),
            x: e.position?.x ?? null,
            y: e.position?.y ?? null,
            killer: label(e.killerId),
            killerPosition: e.killerId ? (POS_LABEL[byId.get(e.killerId)?.position ?? ""] ?? null) : null,
            assisters,
            zone: zoneOf(e.position, me.team),
            gank: !!enemyJungler && involved.includes(enemyJungler.id),
            shutdown: e.shutdownBounty ?? 0,
            lane: [
              ...new Set([...laneIds, ...involved.filter((id): id is number => !!id && byId.has(id))]),
            ].map((id) => snapshot(id, e.timestamp)),
          });
        }
        if (e.killerId === me.id && e.victimId) {
          myKills.push({
            t,
            victimId: e.victimId,
            victim: label(e.victimId) ?? "?",
            solo: !(e.assistingParticipantIds ?? []).length,
          });
        }
      } else if (e.type === "ITEM_PURCHASED" && e.participantId === me.id && e.itemId) {
        purchases.push({ t, itemId: e.itemId });
      } else if (e.type === "ITEM_UNDO" && e.participantId === me.id && e.beforeId) {
        const idx = purchases.map((p) => p.itemId).lastIndexOf(e.beforeId);
        if (idx >= 0) purchases.splice(idx, 1);
      } else if (e.type === "ELITE_MONSTER_KILL" && e.monsterType) {
        const kind = MONSTER_LABEL[e.monsterType] ?? e.monsterType;
        const detail = e.monsterType === "DRAGON" ? (DRAGON_LABEL[e.monsterSubType ?? ""] ?? "") : "";
        objectives.push({ t, team: side(e.killerTeamId), kind, detail });
      } else if (e.type === "BUILDING_KILL") {
        // teamId is the team that LOST the building.
        const lane = e.laneType === "TOP_LANE" ? "top" : e.laneType === "MID_LANE" ? "mid" : "bot";
        const kind = e.buildingType === "INHIBITOR_BUILDING" ? "Inibidor" : "Torre";
        objectives.push({ t, team: e.teamId === me.team ? "eles" : "nós", kind, detail: lane });
      }
    }
    for (const pf of Object.values(f.participantFrames)) {
      base.set(pf.participantId, { current: pf.currentGold, total: pf.totalGold, spent: spentValue(pf.participantId) });
    }
  }

  return {
    matchId,
    durationS: info.gameDuration,
    me,
    laneOpponent,
    players,
    minutes,
    myDeaths,
    myKills,
    items: purchases.filter((p) => isCompletedItem(p.itemId)),
    objectives,
    firstBlood,
    kills,
  };
}
