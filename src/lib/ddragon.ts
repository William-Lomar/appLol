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

export type RuneInfo = { name: string; icon: string };

/** Rune trees and runes by id, with pt_BR names and full icon URLs. */
export const getRunes = unstable_cache(
  async (): Promise<Record<number, RuneInfo>> => {
    const version = await getDDragonVersion();
    const res = await fetch(
      `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/runesReforged.json`,
      { cache: "no-store", signal: AbortSignal.timeout(10_000) },
    );
    type Tree = {
      id: number;
      name: string;
      icon: string;
      slots: { runes: { id: number; name: string; icon: string }[] }[];
    };
    const trees = (await res.json()) as Tree[];
    const out: Record<number, RuneInfo> = {};
    const url = (p: string) => `https://ddragon.leagueoflegends.com/cdn/img/${p}`;
    for (const t of trees) {
      out[t.id] = { name: t.name, icon: url(t.icon) };
      for (const slot of t.slots) for (const r of slot.runes) out[r.id] = { name: r.name, icon: url(r.icon) };
    }
    const shard = (file: string) =>
      `https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/perk-images/statmods/${file}.png`;
    Object.assign(out, {
      5001: { name: "Vida crescente", icon: shard("statmodshealthscalingicon") },
      5005: { name: "Velocidade de ataque", icon: shard("statmodsattackspeedicon") },
      5007: { name: "Aceleração de habilidade", icon: shard("statmodscdrscalingicon") },
      5008: { name: "Força adaptativa", icon: shard("statmodsadaptiveforceicon") },
      5010: { name: "Velocidade de movimento", icon: shard("statmodsmovementspeedicon") },
      5011: { name: "Vida", icon: shard("statmodshealthplusicon") },
      5013: { name: "Tenacidade e resistência a lentidão", icon: shard("statmodstenacityicon") },
    } satisfies Record<number, RuneInfo>);
    return out;
  },
  ["ddragon-runes-v1"],
  { revalidate: 60 * 60 * 12 },
);

export type ItemInfo = { name: string; total: number; upgradable: boolean; boots: boolean; consumable: boolean };

/** Item names and costs (pt_BR), used to tell finished items from components. */
export const getItems = unstable_cache(
  async (): Promise<Record<number, ItemInfo>> => {
    const version = await getDDragonVersion();
    const res = await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/item.json`, {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json()) as {
      data: Record<string, { name: string; gold: { total: number }; into?: string[]; tags?: string[] }>;
    };
    const out: Record<number, ItemInfo> = {};
    for (const [id, it] of Object.entries(data.data)) {
      out[Number(id)] = {
        name: it.name,
        total: it.gold.total,
        upgradable: !!it.into?.length,
        boots: !!it.tags?.includes("Boots"),
        consumable: !!it.tags?.includes("Consumable") || !!it.tags?.includes("Trinket"),
      };
    }
    return out;
  },
  ["ddragon-items-v1"],
  { revalidate: 60 * 60 * 12 },
);

/** Legendary items (no further upgrade, ≥ 2000 gold) and tier-2 boots count as "finished". */
export function isFinishedItem(items: Record<number, ItemInfo>, id: number) {
  const it = items[id];
  if (!it || it.consumable) return false;
  if (it.boots) return it.total >= 900;
  return !it.upgradable && it.total >= 2000;
}

export type SpellInfo = { name: string; icon: string };

/** Summoner spells by numeric id (4 = Flash), with pt_BR names and icon URLs. */
export const getSpells = unstable_cache(
  async (): Promise<Record<number, SpellInfo>> => {
    const version = await getDDragonVersion();
    const res = await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/summoner.json`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { data: Record<string, { key: string; name: string; image: { full: string } }> };
    const out: Record<number, SpellInfo> = {};
    for (const s of Object.values(data.data)) {
      out[Number(s.key)] = {
        name: s.name,
        icon: `https://ddragon.leagueoflegends.com/cdn/${version}/img/spell/${s.image.full}`,
      };
    }
    return out;
  },
  ["ddragon-spells-v1"],
  { revalidate: 60 * 60 * 12 },
);
