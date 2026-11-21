import type { Position } from "./opgg/api";

export const SUMMONER = {
  gameName: process.env.RIOT_GAME_NAME ?? "Kuroi Washi",
  tagLine: process.env.RIOT_TAG_LINE ?? "br1",
  region: process.env.RIOT_REGION ?? "BR",
};

/** Positions the user plays (no jungle). */
export const MY_POSITIONS: Position[] = ["top", "mid", "adc", "support"];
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
