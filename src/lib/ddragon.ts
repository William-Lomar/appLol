import "server-only";
import { unstable_cache } from "next/cache";

export const getDDragonVersion = unstable_cache(
  async (): Promise<string> => {
    try {
      const res = await fetch("https://ddragon.leagueoflegends.com/api/versions.json", {
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      const versions = (await res.json()) as string[];
      return versions[0];
    } catch {
      return "16.23.1";
    }
  },
  ["ddragon-version-v1"],
  { revalidate: 60 * 60 * 12 },
);

export function championIconUrl(version: string, key: string) {
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${key}.png`;
}

export function itemIconUrl(version: string, id: number) {
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${id}.png`;
}
