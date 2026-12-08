import type { Position } from "./opgg/api";

/** A Riot account (each user has one, stored in the users table). */
export type RiotAccount = { gameName: string; tagLine: string; region: string };

/** Positions available for favorites and matchups (in map order). */
export const MY_POSITIONS: Position[] = ["top", "jungle", "mid", "adc", "support"];
export const ALL_POSITIONS: Position[] = ["top", "jungle", "mid", "adc", "support"];

export const POSITION_LABEL: Record<Position, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  adc: "ADC",
  support: "Suporte",
};

export function isPosition(v: unknown): v is Position {
  return typeof v === "string" && (ALL_POSITIONS as string[]).includes(v);
}

/** OP.GG pages for an account. The match link needs the game's start time (ms). */
export function opggProfileUrl(a: RiotAccount) {
  return `https://op.gg/lol/summoners/${a.region.toLowerCase()}/${encodeURIComponent(`${a.gameName}-${a.tagLine}`)}`;
}

export function opggMatchUrl(a: RiotAccount, matchId: string, startedAt: string) {
  return `${opggProfileUrl(a)}/matches/${encodeURIComponent(matchId)}/${new Date(startedAt).getTime()}`;
}
