import "server-only";
import type { RiotAccount } from "./config";
import { ensureSchema, getSql } from "./db";
import { requireUser } from "./session";
import { getGameDetailScores, getMatches, type DetailParticipant, type Match } from "./opgg/api";

export type Badge = "MVP" | "ACE";

/**
 * OP.GG's rule: MVP is the best OP Score of the winning team, ACE the best of the losing team.
 * Returns null when the target is not the best of their team.
 */
export function badgeFromDetail(players: DetailParticipant[], account: RiotAccount): Badge | null | undefined {
  const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();
  const me =
    players.find((p) => p.is_target) ??
    players.find(
      (p) =>
        norm(p.summoner?.game_name) === norm(account.gameName) &&
        norm(p.summoner?.tagline) === norm(account.tagLine),
    );
  // undefined = could not tell (try again later); null = not the best of the team.
  if (!me || me.stats.op_score == null) return undefined;
  const team = players.filter((p) => p.team_key === me.team_key);
  const best = Math.max(...team.map((p) => p.stats.op_score ?? -Infinity));
  if (me.stats.op_score < best) return null;
  return me.stats.result === "WIN" ? "MVP" : "ACE";
}

export type StoredMatch = {
  id: string;
  played_at: string;
  game_type: string;
  duration_s: number;
  champion_id: number;
  champion_name: string;
  position: string | null;
  result: string;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  damage: number;
  gold: number | null;
  wards_placed: number | null;
  op_score_rank: number | null;
  op_score: number | null;
  badge: Badge | null;
  riot_match_id: string | null;
  avg_tier: string | null;
  avg_division: number | null;
  items: number[];
  items_names: string[];
  analise: string | null;
  analise_updated_at: string | null;
};

async function owner() {
  return (await requireUser()).username;
}

/** Remakes (≤ 5 min) are not worth keeping. */
export const MIN_DURATION_S = 300;

/** Inserts matches not yet stored and returns how many were new. Existing rows (and their analysis) are left untouched. */
export async function storeMatches(matches: Match[]): Promise<number> {
  const rows = matches
    .filter((m) => m.participants[0] && m.game_length_second > MIN_DURATION_S)
    .map((m) => {
      const p = m.participants[0];
      return {
        id: m.id,
        played_at: m.created_at,
        game_type: m.game_type,
        duration_s: m.game_length_second,
        champion_id: p.champion_id,
        champion_name: p.champion_name,
        position: p.position,
        result: p.stats.result,
        kills: p.stats.kill,
        deaths: p.stats.death,
        assists: p.stats.assist,
        cs: p.stats.minion_kill + p.stats.neutral_minion_kill,
        damage: p.stats.total_damage_dealt_to_champions,
        gold: p.stats.gold_earned ?? null,
        wards_placed: p.stats.ward_place ?? null,
        op_score_rank: p.stats.op_score_rank ?? null,
        op_score: p.stats.op_score ?? null,
        items: p.items ?? [],
        items_names: p.items_names ?? [],
        avg_tier: m.average_tier_info?.tier ?? null,
        avg_division: m.average_tier_info?.division ?? null,
      };
    });
  if (!rows.length) return 0;

  await ensureSchema();
  const sql = getSql();
  const user = await owner();
  const inserted = (await sql`
    INSERT INTO matches (
      id, username, played_at, game_type, duration_s, champion_id, champion_name, position, result,
      kills, deaths, assists, cs, damage, gold, wards_placed, op_score_rank, op_score, items, items_names,
      avg_tier, avg_division
    )
    SELECT
      r.id, ${user}, r.played_at, r.game_type, r.duration_s, r.champion_id, r.champion_name, r.position, r.result,
      r.kills, r.deaths, r.assists, r.cs, r.damage, r.gold, r.wards_placed, r.op_score_rank, r.op_score,
      ARRAY(SELECT jsonb_array_elements_text(r.items)::int),
      ARRAY(SELECT jsonb_array_elements_text(r.items_names)),
      r.avg_tier, r.avg_division
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(
      id text, played_at timestamptz, game_type text, duration_s int, champion_id int, champion_name text,
      position text, result text, kills int, deaths int, assists int, cs int, damage int, gold int,
      wards_placed int, op_score_rank int, op_score real, items jsonb, items_names jsonb,
      avg_tier text, avg_division int
    )
    -- Never touches the analysis; only fills columns on rows stored before they existed.
    ON CONFLICT (username, id) DO UPDATE SET
      op_score = COALESCE(matches.op_score, EXCLUDED.op_score),
      avg_tier = COALESCE(matches.avg_tier, EXCLUDED.avg_tier),
      avg_division = COALESCE(matches.avg_division, EXCLUDED.avg_division)
      WHERE (matches.op_score IS NULL AND EXCLUDED.op_score IS NOT NULL)
         OR (matches.avg_tier IS NULL AND EXCLUDED.avg_tier IS NOT NULL)
    RETURNING (xmax = 0) AS is_new
  `) as { is_new: boolean }[];
  return inserted.filter((r) => r.is_new).length; // backfills are not new games
}

/**
 * Sets MVP/ACE on stored matches not checked yet. Being 1st of the whole game settles it
 * without another call; otherwise the game detail (all 10 players) is fetched once.
 */
export async function fillBadges(limit = 20): Promise<number> {
  await ensureSchema();
  const sql = getSql();
  const user = await requireUser();
  const pending = (await sql`
    SELECT id, played_at, result, op_score_rank FROM matches
    WHERE username = ${user.username} AND badge_checked_at IS NULL
    ORDER BY played_at DESC LIMIT ${limit}
  `) as { id: string; played_at: string; result: string; op_score_rank: number | null }[];

  let done = 0;
  const queue = [...pending];
  async function worker() {
    for (let m = queue.shift(); m; m = queue.shift()) {
      try {
        let badge: Badge | null | undefined;
        if (m.op_score_rank === 1) {
          badge = m.result === "WIN" ? "MVP" : "ACE";
        } else {
          badge = badgeFromDetail(
            await getGameDetailScores(m.id, new Date(m.played_at).toISOString(), user.region, `${user.gameName}#${user.tagLine}`),
            user,
          );
        }
        if (badge === undefined) {
          console.warn("fillBadges: player not found in game detail", m.id);
          continue;
        }
        await sql`UPDATE matches SET badge = ${badge}, badge_checked_at = now() WHERE username = ${user.username} AND id = ${m.id}`;
        done++;
      } catch (e) {
        console.error("fillBadges", m.id, e); // retried on the next sync
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  return done;
}

/** Badges for the given match ids (only those already checked). */
export async function getBadges(ids: string[]): Promise<Map<string, Badge>> {
  if (!ids.length) return new Map();
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT id, badge FROM matches WHERE username = ${await owner()} AND id = ANY(${ids}) AND badge IS NOT NULL
  `) as { id: string; badge: Badge }[];
  return new Map(rows.map((r) => [r.id, r.badge]));
}

/** Fetches recent matches from OP.GG, stores the new ones and tags them. Never throws on DB errors. */
export async function syncMatches(): Promise<{ matches: Match[]; stored: number; error?: string }> {
  const user = await requireUser();
  const matches = await getMatches(user.gameName, user.tagLine, user.region);
  try {
    const stored = await storeMatches(matches);
    await fillBadges();
    return { matches, stored };
  } catch (e) {
    console.error("syncMatches", e);
    return { matches, stored: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function listStoredMatches(limit = 200): Promise<StoredMatch[]> {
  await ensureSchema();
  const sql = getSql();
  return (await sql`
    SELECT id, played_at, game_type, duration_s, champion_id, champion_name, position, result,
           kills, deaths, assists, cs, damage, gold, wards_placed, op_score_rank, op_score, badge, riot_match_id, avg_tier, avg_division, items, items_names,
           analise, analise_updated_at
    FROM matches
    WHERE username = ${await owner()}
    ORDER BY played_at DESC
    LIMIT ${limit}
  `) as StoredMatch[];
}

/** Saves (or, with null, removes) the Markdown analysis of one of the user's matches. False when the match is not theirs. */
export async function saveAnalysis(id: string, text: string | null): Promise<boolean> {
  await ensureSchema();
  const clean = text?.trim() ? text.trim() : null;
  const rows = await getSql()`
    UPDATE matches SET analise = ${clean}, analise_updated_at = ${clean ? new Date().toISOString() : null}
    WHERE username = ${await owner()} AND id = ${id}
    RETURNING id
  `;
  return rows.length > 0;
}

export async function getStoredMatch(id: string): Promise<StoredMatch | null> {
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT id, played_at, game_type, duration_s, champion_id, champion_name, position, result,
           kills, deaths, assists, cs, damage, gold, wards_placed, op_score_rank, op_score, badge, riot_match_id, avg_tier, avg_division, items, items_names,
           analise, analise_updated_at
    FROM matches
    WHERE username = ${await owner()} AND id = ${id}
  `) as StoredMatch[];
  return rows[0] ?? null;
}
