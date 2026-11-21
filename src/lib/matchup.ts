import "server-only";
import {
  getLaneMatchup,
  getSynergies,
  type Champion,
  type LaneMatchup,
  type Position,
  type Synergy,
} from "./opgg/api";

/** Below this many games the win rate is shown, but flagged as unreliable. */
export const MIN_SAMPLE = 100;

export type SynergyResult = {
  play: number;
  win: number;
  winRate: number;
  tier: number | null;
};

export type FavoriteResult = {
  champion: Champion;
  vs: LaneMatchup | null;
  vsError: string | null;
  synergy: SynergyResult | null;
  /** Estimated win rate combining both signals (additive over a 50% baseline). */
  score: number | null;
};

export const DEFAULT_ALLY_POSITION: Record<Position, Position> = {
  adc: "support",
  support: "adc",
  mid: "jungle",
  top: "jungle",
  jungle: "mid",
};

function toSynergy(s: Synergy): SynergyResult {
  return {
    play: s.play,
    win: s.win,
    winRate: s.play ? s.win / s.play : s.win_rate,
    tier: s.synergy_tier_data?.tier ?? null,
  };
}

function reliableRate(rate: number | null | undefined, play: number) {
  return rate != null && play >= MIN_SAMPLE ? rate : null;
}

export async function rankFavorites({
  position,
  favorites,
  opponent,
  ally,
  allyPosition,
}: {
  position: Position;
  favorites: Champion[];
  opponent: Champion | null;
  ally: Champion | null;
  allyPosition: Position;
}): Promise<{ results: FavoriteResult[]; allyTop: Synergy[] }> {
  // One call from the ally's side covers its top-10 partners in our position.
  const allySide =
    ally && allyPosition !== position
      ? await getSynergies(ally.arg, allyPosition, position).catch(() => [] as Synergy[])
      : [];

  const results = await Promise.all(
    favorites.map(async (champion): Promise<FavoriteResult> => {
      const vsPromise = opponent
        ? getLaneMatchup(position, champion.arg, opponent.arg, opponent.id).then(
            (v) => ({ v, e: null as string | null }),
            (e: unknown) => ({ v: null, e: e instanceof Error ? e.message : String(e) }),
          )
        : Promise.resolve({ v: null, e: null });

      const synPromise = (async (): Promise<SynergyResult | null> => {
        if (!ally || allyPosition === position) return null;
        const fromAlly = allySide.find((s) => s.synergy_champion_id === champion.id);
        if (fromAlly) return toSynergy(fromAlly);
        // Not in the ally's top 10: try from our champion's side.
        const mine = await getSynergies(champion.arg, position, allyPosition).catch(() => [] as Synergy[]);
        const fromMine = mine.find((s) => s.synergy_champion_id === ally.id);
        return fromMine ? toSynergy(fromMine) : null;
      })();

      const [{ v: vs, e: vsError }, synergy] = await Promise.all([vsPromise, synPromise]);

      const vsRate = reliableRate(vs?.winRate, vs?.play ?? 0);
      const synRate = reliableRate(synergy?.winRate, synergy?.play ?? 0);
      let score: number | null = null;
      if (vsRate != null && synRate != null) score = vsRate + synRate - 0.5;
      else score = vsRate ?? synRate ?? null;

      return { champion, vs, vsError, synergy, score };
    }),
  );

  results.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return { results, allyTop: allySide };
}
