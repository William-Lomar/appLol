import "server-only";
import { SUMMONER } from "./config";
import { ensureSchema, getSql } from "./db";
import { getMatches, type Match } from "./opgg/api";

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
  items: number[];
  items_names: string[];
  analise: string | null;
  analise_updated_at: string | null;
};

function owner() {
  const user = process.env.APP_USERNAME;
  if (!user) throw new Error("APP_USERNAME não está configurado.");
  return user;
}

/** Remakes (≤ 5 min) are not worth keeping. */
export const MIN_DURATION_S = 300;

/** Inserts matches not yet stored. Existing rows (and their analysis) are left untouched. */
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
      };
    });
  if (!rows.length) return 0;

  await ensureSchema();
  const sql = getSql();
  const inserted = (await sql`
    INSERT INTO matches (
      id, username, played_at, game_type, duration_s, champion_id, champion_name, position, result,
      kills, deaths, assists, cs, damage, gold, wards_placed, op_score_rank, op_score, items, items_names
    )
    SELECT
      r.id, ${owner()}, r.played_at, r.game_type, r.duration_s, r.champion_id, r.champion_name, r.position, r.result,
      r.kills, r.deaths, r.assists, r.cs, r.damage, r.gold, r.wards_placed, r.op_score_rank, r.op_score,
      ARRAY(SELECT jsonb_array_elements_text(r.items)::int),
      ARRAY(SELECT jsonb_array_elements_text(r.items_names))
    FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS r(
      id text, played_at timestamptz, game_type text, duration_s int, champion_id int, champion_name text,
      position text, result text, kills int, deaths int, assists int, cs int, damage int, gold int,
      wards_placed int, op_score_rank int, op_score real, items jsonb, items_names jsonb
    )
    -- Never touches the analysis; only fills the score on rows stored before it existed.
    ON CONFLICT (id) DO UPDATE SET op_score = EXCLUDED.op_score
      WHERE matches.op_score IS NULL AND EXCLUDED.op_score IS NOT NULL
    RETURNING id
  `) as { id: string }[];
  return inserted.length; // new rows plus backfilled scores
}

/** Fetches recent matches from OP.GG and stores the new ones. Never throws. */
export async function syncMatches(): Promise<{ matches: Match[]; stored: number; error?: string }> {
  const matches = await getMatches(SUMMONER.gameName, SUMMONER.tagLine, SUMMONER.region);
  try {
    return { matches, stored: await storeMatches(matches) };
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
           kills, deaths, assists, cs, damage, gold, wards_placed, op_score_rank, op_score, items, items_names,
           analise, analise_updated_at
    FROM matches
    WHERE username = ${owner()}
    ORDER BY played_at DESC
    LIMIT ${limit}
  `) as StoredMatch[];
}

export async function getStoredMatch(id: string): Promise<StoredMatch | null> {
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT id, played_at, game_type, duration_s, champion_id, champion_name, position, result,
           kills, deaths, assists, cs, damage, gold, wards_placed, op_score_rank, op_score, items, items_names,
           analise, analise_updated_at
    FROM matches
    WHERE username = ${owner()} AND id = ${id}
  `) as StoredMatch[];
  return rows[0] ?? null;
}
