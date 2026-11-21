export function pct(v: number | null | undefined, digits = 1) {
  if (v == null || Number.isNaN(v)) return "—";
  return `${(v * 100).toFixed(digits).replace(".", ",")}%`;
}

export function int(v: number) {
  return v.toLocaleString("pt-BR");
}

export function duration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function timeAgo(iso: string, now = Date.now()) {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.round(diff / 60000);
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ontem" : `há ${d} dias`;
}

export function dateTimeBR(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const QUEUE_LABEL: Record<string, string> = {
  SOLORANKED: "Solo/Duo",
  FLEXRANKED: "Flex",
  NORMAL: "Normal",
  ARAM: "ARAM",
  URF: "URF",
  ARENA: "Arena",
  BOT: "Bots",
  CLASH: "Clash",
};

export const TIER_LABEL: Record<string, string> = {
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

/** Win-rate color: blue above 52%, red below 48%. */
export function wrClass(v: number | null | undefined) {
  if (v == null) return "text-muted";
  if (v >= 0.52) return "text-win";
  if (v <= 0.48) return "text-loss";
  return "text-fg";
}

/** OP.GG OP Score (0–10) with one decimal, pt-BR. */
export function opScore(v: number | null | undefined) {
  return v == null ? "—" : v.toFixed(1).replace(".", ",");
}

export function opScoreClass(v: number | null | undefined) {
  if (v == null) return "text-muted";
  if (v >= 7) return "text-gold-strong";
  if (v >= 5) return "text-fg";
  return "text-loss";
}
