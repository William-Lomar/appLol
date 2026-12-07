/** Rank helpers shared by server and client code (no server-only imports here). */

export const TIERS = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER",
  "GRANDMASTER",
  "CHALLENGER",
] as const;

export const TIER_PT: Record<string, string> = {
  IRON: "Ferro",
  BRONZE: "Bronze",
  SILVER: "Prata",
  GOLD: "Ouro",
  PLATINUM: "Platina",
  EMERALD: "Esmeralda",
  DIAMOND: "Diamante",
  MASTER: "Mestre",
  GRANDMASTER: "Grão-Mestre",
  CHALLENGER: "Desafiante",
};

export const APEX = new Set(["MASTER", "GRANDMASTER", "CHALLENGER"]);

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };

/** "II" or 2 → 2. */
export function divisionNumber(d: string | number | null | undefined): number | null {
  if (d == null) return null;
  if (typeof d === "number") return d;
  return ROMAN[d.toUpperCase()] ?? (Number(d) || null);
}

/**
 * A rank on one numeric scale: Iron IV = 0, Iron I = 3, Bronze IV = 4 … Diamond I = 27,
 * Master and above = 28+ (apex tiers have no divisions, so each counts as one step).
 */
export function rankScore(tier: string | null | undefined, division: string | number | null | undefined): number | null {
  if (!tier) return null;
  const i = TIERS.indexOf(tier.toUpperCase() as (typeof TIERS)[number]);
  if (i < 0) return null;
  if (i >= 7) return 28 + (i - 7);
  const d = divisionNumber(division) ?? 4;
  return i * 4 + (4 - d);
}

/** Back from the scale to a tier and division (rounded to the nearest division). */
export function scoreToRank(score: number): { tier: string; division: number | null } {
  const s = Math.max(0, Math.round(score));
  if (s >= 28) return { tier: TIERS[Math.min(9, 7 + (s - 28))], division: null };
  return { tier: TIERS[Math.floor(s / 4)], division: 4 - (s % 4) };
}

export function averageRank(ranks: { tier: string | null | undefined; division: string | number | null | undefined }[]) {
  const scores = ranks.map((r) => rankScore(r.tier, r.division)).filter((s): s is number => s != null);
  if (!scores.length) return null;
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  return { ...scoreToRank(mean), score: mean, count: scores.length };
}

const ROMAN_OF = ["", "I", "II", "III", "IV"];

/** "Bronze II", "Mestre". */
export function rankLabel(tier: string | null | undefined, division: string | number | null | undefined, short = false) {
  if (!tier) return "Sem elo";
  const name = TIER_PT[tier.toUpperCase()] ?? tier;
  if (APEX.has(tier.toUpperCase())) return name;
  const d = divisionNumber(division);
  if (d == null) return name;
  return short ? `${name} ${d}` : `${name} ${ROMAN_OF[d] ?? d}`;
}

export function rankEmblemUrl(tier: string) {
  return `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests/${tier.toLowerCase()}.png`;
}
