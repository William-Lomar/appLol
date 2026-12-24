import "server-only";
import { unstable_cache } from "next/cache";
import { callOpgg } from "./client";

export type Position = "top" | "mid" | "adc" | "support" | "jungle";

// ---------- Champions ----------

export type Champion = { id: number; key: string; name: string; arg: string };

/** "Kai'Sa" -> "KAISA", "Dr. Mundo" -> "DR_MUNDO", "Nunu & Willump" -> "NUNU_WILLUMP" */
export function toOpggArg(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['.]/g, "")
    .replace(/&/g, " ")
    .trim()
    .split(/\s+/)
    .join("_")
    .toUpperCase();
}

export const getChampions = unstable_cache(
  async (): Promise<Champion[]> => {
    const r = await callOpgg<{
      data: { champions: { champion_id: number; key: string; name: string }[] };
    }>("lol_list_champions", {
      lang: "en_US",
      desired_output_fields: ["data.champions[].{champion_id,key,name}"],
    });
    return r.data.champions
      .filter((c) => c.champion_id < 10000) // skip seasonal variants
      .map((c) => ({ id: c.champion_id, key: c.key, name: c.name, arg: toOpggArg(c.name) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
  ["opgg-champions-v1"],
  { revalidate: 60 * 60 * 24 },
);

export async function findChampion(nameOrKey: string): Promise<Champion | undefined> {
  const needle = nameOrKey.trim().toLowerCase();
  if (!needle) return undefined;
  const all = await getChampions();
  return (
    all.find((c) => c.name.toLowerCase() === needle) ??
    all.find((c) => c.key.toLowerCase() === needle) ??
    all.find((c) => c.arg.toLowerCase() === needle) ??
    all.find((c) => c.name.toLowerCase().startsWith(needle))
  );
}

// ---------- Summoner ----------

export type RankEntry = {
  game_type: string;
  win: number | null;
  lose: number | null;
  tier_info: { tier: string | null; division: number | null; lp: number | null; tier_image_url: string };
};

export type Profile = {
  game_name: string;
  tagline: string;
  profile_image_url: string;
  level: number;
  league_stats: RankEntry[];
  most_champions: {
    champion_stats: {
      id: number;
      champion_name: string;
      play: number;
      win: number;
      lose: number;
      kill: number;
      death: number;
      assist: number;
    }[];
  } | null;
};

/** Cache tags for the home page data, cleared by the "Atualizar" button. */
export const OPGG_PROFILE_TAG = "opgg-profile";
export const OPGG_MATCHES_TAG = "opgg-matches";

/**
 * OP.GG's MCP server caches replies by the exact arguments and can keep serving an old one
 * for days (new games show on op.gg but not here). Shuffling the field names inside each
 * `{...}` asks for the same data under a different cache key.
 */
function freshFields(fields: string[]): string[] {
  return fields.map((field) =>
    field.replace(/\{([^}]*)\}$/, (_, list: string) => {
      const names = list.split(",");
      for (let i = names.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [names[i], names[j]] = [names[j], names[i]];
      }
      return `{${names.join(",")}}`;
    }),
  );
}

export const getProfile = unstable_cache(
  async (gameName: string, tagLine: string, region: string): Promise<Profile> => {
    const r = await callOpgg<{ data: { summoner: Profile } }>("lol_get_summoner_profile", {
      game_name: gameName,
      tag_line: tagLine,
      region,
      lang: "pt_BR",
      desired_output_fields: freshFields([
        "data.summoner.{game_name,tagline,level,profile_image_url}",
        "data.summoner.league_stats[].{game_type,win,lose}",
        "data.summoner.league_stats[].tier_info.{tier,division,lp,tier_image_url}",
        "data.summoner.most_champions.champion_stats[].{id,champion_name,play,win,lose,kill,death,assist}",
      ]),
    });
    return r.data.summoner;
  },
  ["opgg-profile-v1"],
  { revalidate: 60 * 5, tags: [OPGG_PROFILE_TAG] },
);

export type Match = {
  id: string;
  created_at: string;
  game_type: string;
  game_length_second: number;
  /** Average rank of the 10 players, as OP.GG computes it. */
  average_tier_info?: { tier: string | null; division: number | null } | null;
  participants: {
    champion_id: number;
    champion_name: string;
    position: string | null;
    items: number[];
    items_names: string[];
    stats: {
      kill: number;
      death: number;
      assist: number;
      result: string;
      minion_kill: number;
      neutral_minion_kill: number;
      total_damage_dealt_to_champions: number;
      op_score_rank: number;
      op_score: number | null;
      gold_earned: number;
      ward_place: number;
    };
  }[];
};

export const getMatches = unstable_cache(
  async (gameName: string, tagLine: string, region: string): Promise<Match[]> => {
    const r = await callOpgg<{ data: { game_history: Match[] } }>("lol_list_summoner_matches", {
      game_name: gameName,
      tag_line: tagLine,
      region,
      limit: 20,
      lang: "pt_BR",
      desired_output_fields: freshFields([
        "data.game_history[].{id,created_at,game_type,game_length_second}",
        "data.game_history[].average_tier_info.{tier,division}",
        "data.game_history[].participants[].{champion_id,champion_name,position,items[],items_names[]}",
        "data.game_history[].participants[].stats.{kill,death,assist,result,minion_kill,neutral_minion_kill,total_damage_dealt_to_champions,op_score,op_score_rank,gold_earned,ward_place}",
      ]),
    });
    return r.data.game_history ?? [];
  },
  ["opgg-matches-v4"],
  { revalidate: 60 * 5, tags: [OPGG_MATCHES_TAG] },
);

// ---------- Matchups ----------

export type LaneMatchup = {
  /** Our champion's games against the opponent in this lane. */
  play: number;
  win: number;
  winRate: number | null;
  /** Our champion's overall win rate in this position. */
  baseWinRate: number | null;
  laneAdvantage: string | null;
  soloKillAdvantage: string | null;
  playStyle: string | null;
  tip: string | null;
  build: MatchupBuild;
  runes: RunePage | null;
  spells: SpellSet | null;
};

export type SpellSet = { ids: number[]; play: number; win: number };

export type RunePage = {
  primaryPageId: number;
  primaryRuneIds: number[];
  secondaryPageId: number;
  secondaryRuneIds: number[];
  statModIds: number[];
  play: number;
  win: number;
};

export type BuildSet = { items: { id: number; name: string }[]; play: number; win: number };
export type MatchupBuild = { starter: BuildSet | null; core: BuildSet | null; boots: BuildSet | null };

type RawBuildSet = { ids: number[]; ids_names: string[]; play: number; win: number };

function toBuildSet(raw: RawBuildSet[] | undefined): BuildSet | null {
  const top = raw?.[0];
  if (!top?.ids?.length) return null;
  return {
    items: top.ids.map((id, i) => ({ id, name: top.ids_names?.[i] ?? "" })),
    play: top.play,
    win: top.win,
  };
}

type GuideJson = {
  data: {
    summary?: {
      positions?: { name: string; stats: { win_rate: number } }[];
    };
    counters?: { champion_id: number; play: number; win: number }[];
    core_items?: RawBuildSet[];
    boots?: RawBuildSet[];
    starter_items?: RawBuildSet[];
    runes?: {
      primary_page_id: number;
      primary_rune_ids: number[];
      secondary_page_id: number;
      secondary_rune_ids: number[];
      stat_mod_ids: number[];
      play: number;
      win: number;
    }[];
    summoner_spells?: { ids: number[]; play: number; win: number }[];
    opponent_champion_tip?: string;
    lane_advantage_champion?: string;
    lane_solo_kill_advantage_champion?: string;
    recommended_play_style?: string;
  };
};

export const getLaneMatchup = unstable_cache(
  async (
    position: Position,
    myArg: string,
    opponentArg: string,
    opponentId: number,
  ): Promise<LaneMatchup> => {
    const r = await callOpgg<GuideJson>("lol_get_lane_matchup_guide", {
      position,
      my_champion: myArg,
      opponent_champion: opponentArg,
      lang: "pt_BR",
    });
    const d = r.data ?? {};
    const c = d.counters?.find((x) => x.champion_id === opponentId);
    const posName = position === "adc" ? "ADC" : position.toUpperCase();
    const base = d.summary?.positions?.find((p) => p.name === posName)?.stats.win_rate ?? null;
    return {
      play: c?.play ?? 0,
      win: c?.win ?? 0,
      winRate: c && c.play > 0 ? c.win / c.play : null,
      baseWinRate: base,
      laneAdvantage: d.lane_advantage_champion ?? null,
      soloKillAdvantage: d.lane_solo_kill_advantage_champion ?? null,
      playStyle: d.recommended_play_style ?? null,
      tip: d.opponent_champion_tip ?? null,
      build: {
        starter: toBuildSet(d.starter_items),
        core: toBuildSet(d.core_items),
        boots: toBuildSet(d.boots),
      },
      runes: d.runes?.[0]
        ? {
            primaryPageId: d.runes[0].primary_page_id,
            primaryRuneIds: d.runes[0].primary_rune_ids ?? [],
            secondaryPageId: d.runes[0].secondary_page_id,
            secondaryRuneIds: d.runes[0].secondary_rune_ids ?? [],
            statModIds: d.runes[0].stat_mod_ids ?? [],
            play: d.runes[0].play,
            win: d.runes[0].win,
          }
        : null,
      spells: d.summoner_spells?.[0]?.ids?.length
        ? { ids: d.summoner_spells[0].ids, play: d.summoner_spells[0].play, win: d.summoner_spells[0].win }
        : null,
    };
  },
  ["opgg-lane-matchup-v4"],
  { revalidate: 60 * 60 * 6 },
);

// ---------- Synergies ----------

export type Synergy = {
  champion_id: number;
  synergy_champion_id: number;
  play: number;
  win: number;
  win_rate: number;
  synergy_tier_data: { tier: number } | null;
};

/** Top synergies (OP.GG returns the top 10) for `champion` with allies in `synergyPosition`. */
export const getSynergies = unstable_cache(
  async (championArg: string, myPosition: Position, synergyPosition: Position): Promise<Synergy[]> => {
    const r = await callOpgg<{ data?: { synergies?: Synergy[] } } | []>("lol_get_champion_synergies", {
      champion: championArg,
      my_position: myPosition,
      synergy_position: synergyPosition,
      lang: "en_US",
      desired_output_fields: [
        "data.synergies[].{champion_id,synergy_champion_id,play,win,win_rate}",
        "data.synergies[].synergy_tier_data.{tier}",
      ],
    });
    return Array.isArray(r) ? [] : (r.data?.synergies ?? []);
  },
  ["opgg-synergies-v1"],
  { revalidate: 60 * 60 * 6 },
);

// ---------- Lane meta (which champions play each role) ----------

export type LaneMetaEntry = { id: number; tier: number; winRate: number; pickRate: number };
export type LaneMeta = Record<Position, LaneMetaEntry[]>;

type MetaRow = {
  champion: string;
  is_rip: boolean;
  win_rate: number;
  pick_rate: number;
  role_rate: number;
  tier: number;
};

/** Champions seen in each position, most picked first. */
export const getLaneMeta = unstable_cache(
  async (): Promise<LaneMeta> => {
    const positions: Position[] = ["top", "jungle", "mid", "adc", "support"];
    const [r, champions] = await Promise.all([
      callOpgg<{ data: { positions: Partial<Record<Position, MetaRow[]>> } }>(
        "lol_list_lane_meta_champions",
        {
          position: "all",
          lang: "en_US",
          desired_output_fields: positions.map(
            (p) => `data.positions.${p}[].{champion,is_rip,win_rate,pick_rate,role_rate,tier}`,
          ),
        },
      ),
      getChampions(),
    ]);
    const byName = new Map(champions.map((c) => [c.name.toLowerCase(), c.id]));
    const out = {} as LaneMeta;
    for (const p of positions) {
      out[p] = (r.data.positions[p] ?? [])
        .map((row) => ({
          id: byName.get(row.champion.toLowerCase()) ?? 0,
          tier: row.tier,
          winRate: row.win_rate,
          pickRate: row.pick_rate,
        }))
        .filter((e) => e.id > 0)
        .sort((a, b) => b.pickRate - a.pickRate);
    }
    return out;
  },
  ["opgg-lane-meta-v1"],
  { revalidate: 60 * 60 * 12 },
);

// ---------- Game detail (all 10 players) ----------

export type DetailParticipant = {
  is_target: boolean | null;
  team_key: string;
  summoner: { game_name: string; tagline: string } | null;
  stats: { op_score: number | null; op_score_rank: number | null; result: string };
};

/** A finished game never changes, so its detail is cached for a long time. */
export const getGameDetailScores = unstable_cache(
  async (gameId: string, createdAt: string, region: string, focusRiotId: string): Promise<DetailParticipant[]> => {
    const r = await callOpgg<{ data: { game_detail: { teams: { participants: DetailParticipant[] }[] } } }>(
      "lol_get_summoner_game_detail",
      {
        region,
        game_id: gameId,
        created_at: createdAt,
        // focus_riot_id is what makes OP.GG flag our row with is_target.
        focus_riot_id: focusRiotId,
        lang: "en_US",
        desired_output_fields: [
          "data.game_detail.teams[].participants[].{is_target,team_key}",
          "data.game_detail.teams[].participants[].summoner.{game_name,tagline}",
          "data.game_detail.teams[].participants[].stats.{op_score,op_score_rank,result}",
        ],
      },
    );
    return (r.data?.game_detail?.teams ?? []).flatMap((t) => t.participants ?? []);
  },
  ["opgg-game-detail-scores-v3"],
  { revalidate: 60 * 60 * 24 * 30 },
);

// ---------- Champion build (general, not tied to an opponent) ----------

export type CounterEntry = { championId: number; play: number; winRate: number };

export type ChampionBuild = {
  position: Position;
  play: number | null;
  winRate: number | null;
  pickRate: number | null;
  banRate: number | null;
  tier: number | null;
  rank: number | null;
  spells: SpellSet | null;
  runes: RunePage | null;
  skillPriority: string[];
  skillOrder: string[];
  skillPlay: number;
  skillWin: number;
  starter: BuildSet | null;
  boots: BuildSet | null;
  core: BuildSet | null;
  fourth: BuildSet[];
  fifth: BuildSet[];
  sixth: BuildSet[];
  /** Champions this one beats / loses to most often in the lane. */
  strongAgainst: CounterEntry[];
  weakAgainst: CounterEntry[];
};

type RawCounter = { champion_id: number; play: number; my_win_rate: number };
type RawSkills = { order?: string[]; ids?: string[]; play: number; win: number };
type RawRunes = {
  primary_page_id: number;
  primary_rune_ids: number[];
  secondary_page_id: number;
  secondary_rune_ids: number[];
  stat_mod_ids: number[];
  play: number;
  win: number;
};
type AnalysisJson = {
  data?: {
    summary?: {
      positions?: {
        name: string;
        stats: {
          play: number;
          win_rate: number;
          pick_rate: number;
          ban_rate: number;
          tier_data?: { tier: number; rank: number };
        };
      }[];
    };
    strong_counters?: RawCounter[];
    weak_counters?: RawCounter[];
    core_items?: RawBuildSet | RawBuildSet[];
    boots?: RawBuildSet | RawBuildSet[];
    starter_items?: RawBuildSet | RawBuildSet[];
    fourth_items?: RawBuildSet[];
    fifth_items?: RawBuildSet[];
    sixth_items?: RawBuildSet[];
    summoner_spells?: RawBuildSet | RawBuildSet[];
    runes?: RawRunes | RawRunes[];
    skills?: RawSkills | RawSkills[];
    skill_masteries?: RawSkills | RawSkills[];
  };
};

/** OP.GG sends some of these as a single object and others as a list; take the top entry either way. */
function first<T>(v: T | T[] | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function list<T>(v: T | T[] | undefined): T[] {
  return Array.isArray(v) ? v : v ? [v] : [];
}

export const getChampionBuild = unstable_cache(
  async (championArg: string, position: Position): Promise<ChampionBuild> => {
    const r = await callOpgg<AnalysisJson>("lol_get_champion_analysis", {
      champion: championArg,
      position,
      game_mode: "ranked",
      lang: "pt_BR",
      desired_output_fields: [
        "data.summary.positions[].{name}",
        "data.summary.positions[].stats.{play,win_rate,pick_rate,ban_rate}",
        "data.summary.positions[].stats.tier_data.{tier,rank}",
        "data.strong_counters[].{champion_id,play,my_win_rate}",
        "data.weak_counters[].{champion_id,play,my_win_rate}",
        "data.core_items[].{ids,ids_names,play,win}",
        "data.boots[].{ids,ids_names,play,win}",
        "data.starter_items[].{ids,ids_names,play,win}",
        "data.fourth_items[].{ids,ids_names,play,win}",
        "data.fifth_items[].{ids,ids_names,play,win}",
        "data.sixth_items[].{ids,ids_names,play,win}",
        "data.summoner_spells[].{ids,play,win}",
        "data.runes[].{primary_page_id,primary_rune_ids,secondary_page_id,secondary_rune_ids,stat_mod_ids,play,win}",
        "data.skills[].{order,play,win}",
        "data.skill_masteries[].{ids,play,win}",
      ],
    });
    const d = r.data ?? {};
    const pos = d.summary?.positions?.[0]?.stats;
    const rune = first(d.runes);
    const spells = first(d.summoner_spells);
    const skills = first(d.skills);
    const mastery = first(d.skill_masteries);
    const one = (v: RawBuildSet | RawBuildSet[] | undefined) => toBuildSet(list(v));
    const options = (v: RawBuildSet[] | undefined) =>
      list(v)
        .map((x) => toBuildSet([x]))
        .filter((x): x is BuildSet => !!x)
        .slice(0, 3);
    const counters = (v: RawCounter[] | undefined) =>
      list(v).map((c) => ({ championId: c.champion_id, play: c.play, winRate: c.my_win_rate }));
    return {
      position,
      play: pos?.play ?? null,
      winRate: pos?.win_rate ?? null,
      pickRate: pos?.pick_rate ?? null,
      banRate: pos?.ban_rate ?? null,
      tier: pos?.tier_data?.tier ?? null,
      rank: pos?.tier_data?.rank ?? null,
      spells: spells?.ids?.length ? { ids: spells.ids, play: spells.play, win: spells.win } : null,
      runes: rune
        ? {
            primaryPageId: rune.primary_page_id,
            primaryRuneIds: rune.primary_rune_ids ?? [],
            secondaryPageId: rune.secondary_page_id,
            secondaryRuneIds: rune.secondary_rune_ids ?? [],
            statModIds: rune.stat_mod_ids ?? [],
            play: rune.play,
            win: rune.win,
          }
        : null,
      skillPriority: mastery?.ids ?? [],
      skillOrder: skills?.order ?? [],
      skillPlay: skills?.play ?? 0,
      skillWin: skills?.win ?? 0,
      starter: one(d.starter_items),
      boots: one(d.boots),
      core: one(d.core_items),
      fourth: options(d.fourth_items),
      fifth: options(d.fifth_items),
      sixth: options(d.sixth_items),
      strongAgainst: counters(d.strong_counters),
      weakAgainst: counters(d.weak_counters),
    };
  },
  ["opgg-champion-build-v1"],
  { revalidate: 60 * 60 * 6 },
);
