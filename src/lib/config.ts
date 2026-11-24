import type { Position } from "./opgg/api";

export const SUMMONER = {
  gameName: process.env.RIOT_GAME_NAME ?? "Kuroi Washi",
  tagLine: process.env.RIOT_TAG_LINE ?? "br1",
  region: process.env.RIOT_REGION ?? "BR",
};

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

/** OP.GG pages for the configured account. The match link needs the game's start time (ms). */
export function opggProfileUrl() {
  return `https://op.gg/lol/summoners/${SUMMONER.region.toLowerCase()}/${encodeURIComponent(
    `${SUMMONER.gameName}-${SUMMONER.tagLine}`,
  )}`;
}

export function opggMatchUrl(matchId: string, startedAt: string) {
  return `${opggProfileUrl()}/matches/${encodeURIComponent(matchId)}/${new Date(startedAt).getTime()}`;
}
