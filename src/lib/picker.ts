import "server-only";
import type { PickerData } from "@/components/ChampionPicker";
import { getDDragonVersion } from "./ddragon";
import { getChampions, getLaneMeta, type LaneMeta } from "./opgg/api";

const EMPTY_META: LaneMeta = { top: [], jungle: [], mid: [], adc: [], support: [] };

export async function getPickerData(): Promise<PickerData> {
  const [champions, version, meta] = await Promise.all([
    getChampions(),
    getDDragonVersion(),
    getLaneMeta().catch(() => EMPTY_META), // role filter is a nice-to-have
  ]);
  const roles = {} as PickerData["roles"];
  for (const [pos, list] of Object.entries(meta) as [keyof LaneMeta, LaneMeta[keyof LaneMeta]][]) {
    roles[pos] = list.map(({ id, tier }) => ({ id, tier }));
  }
  return {
    champions: champions.map(({ id, key, name }) => ({ id, key, name })),
    version,
    roles,
  };
}
