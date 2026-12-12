import "server-only";
import { z } from "zod";
import { ALL_POSITIONS, MY_POSITIONS, POSITION_LABEL, isPosition, opggMatchUrl } from "./config";
import { getItems } from "./ddragon";
import { getFavorites } from "./favorites";
import { QUEUE_LABEL } from "./format";
import { DEFAULT_ALLY_POSITION, MIN_SAMPLE, rankFavorites } from "./matchup";
import { getStoredMatch, listStoredMatches, syncMatches, type StoredMatch } from "./matches";
import { findChampion, getChampions, type Champion } from "./opgg/api";
import { getMatchPlayers } from "./players";
import { requireUser, type User } from "./session";
import { getMatchTimeline } from "./timeline";

/**
 * Data behind the assistant tools, shared by the MCP endpoint (Claude Code) and the in-app chat.
 * Everything runs as the current user (cookie or API token via runAsUser).
 */

export class ToolError extends Error {}

const POSITIONS = ALL_POSITIONS as [string, ...string[]];

function pct(v: number | null | undefined) {
  return v == null ? null : `${(v * 100).toFixed(1)}%`;
}

export function matchSummary(m: StoredMatch, user: User) {
  return {
    id: m.id,
    jogada_em: m.played_at,
    fila: QUEUE_LABEL[m.game_type] ?? m.game_type,
    campeao: m.champion_name,
    rota: m.position,
    resultado: m.result === "WIN" ? "Vitória" : m.result === "LOSE" ? "Derrota" : m.result,
    kda: `${m.kills}/${m.deaths}/${m.assists}`,
    cs: m.cs,
    duracao_min: Math.round(m.duration_s / 6) / 10,
    op_score: m.op_score,
    op_score_posicao: m.op_score_rank,
    selo: m.badge,
    elo_medio: m.avg_tier ? `${m.avg_tier}${m.avg_division ? ` ${m.avg_division}` : ""}` : null,
    tem_analise: !!m.analise?.trim(),
    opgg: opggMatchUrl(user, m.id, m.played_at),
  };
}

/** Item names for every item id found in the value (keys "itemId" and "items"). */
async function itemNames(value: unknown): Promise<Record<number, string>> {
  const ids = new Set<number>();
  const walk = (v: unknown, key?: string) => {
    if (Array.isArray(v)) {
      for (const x of v) {
        if (key === "items" && typeof x === "number") ids.add(x);
        else walk(x);
      }
    } else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (k === "itemId" && typeof x === "number") ids.add(x);
        else walk(x, k);
      }
    }
  };
  walk(value);
  ids.delete(0);
  const items = await getItems().catch(() => ({}) as Awaited<ReturnType<typeof getItems>>);
  return Object.fromEntries([...ids].filter((id) => items[id]).map((id) => [id, items[id].name]));
}

// ---------- listar_partidas ----------

export const listMatchesInput = {
  fila: z.enum(["SOLORANKED", "FLEXRANKED", "NORMAL", "ARAM"]).optional().describe("Filtra pela fila"),
  analise: z.enum(["com", "sem"]).optional().describe("Só partidas com ou sem análise"),
  limite: z.number().int().min(1).max(100).default(15),
  sincronizar: z.boolean().default(true).describe("Busca partidas novas no OP.GG antes de listar"),
};
export const listMatchesDescription = (u: User) =>
  `Partidas salvas de ${u.gameName}#${u.tagLine} (mais recentes primeiro). Use o id retornado nas outras ferramentas.`;

export async function listMatches(args: { fila?: string; analise?: "com" | "sem"; limite?: number; sincronizar?: boolean }) {
  const user = await requireUser();
  let novas = 0;
  if (args.sincronizar ?? true) novas = (await syncMatches().catch(() => ({ stored: 0 }))).stored;
  let list = await listStoredMatches();
  if (args.fila) list = list.filter((m) => m.game_type === args.fila);
  if (args.analise) list = list.filter((m) => !!m.analise?.trim() === (args.analise === "com"));
  return {
    conta: `${user.gameName}#${user.tagLine}`,
    novas_sincronizadas: novas,
    partidas: list.slice(0, args.limite ?? 15).map((m) => matchSummary(m, user)),
  };
}

// ---------- detalhe_partida ----------

export const matchDetailInput = {
  id: z.string().describe("id da partida (de listar_partidas)"),
  jogadores: z.boolean().default(true),
  linha_do_tempo: z.boolean().default(true),
};
export const matchDetailDescription =
  "Tudo para analisar uma partida: estatísticas, itens, os 10 jogadores com elo atual (API da Riot) e a " +
  "linha do tempo minuto a minuto (ouro/CS/nível contra o oponente de rota, mortes com local, gank e itens " +
  "dos jogadores da rota, seus abates, TODOS os abates da partida com autor/vítima/assistências e rota de cada um, " +
  "primeiro abate, objetivos e ordem de itens). Inclui a análise já salva, se houver.";

export async function matchDetail(args: { id: string; jogadores?: boolean; linha_do_tempo?: boolean }) {
  const user = await requireUser();
  const match = await getStoredMatch(args.id);
  if (!match) throw new ToolError(`Partida ${args.id} não encontrada entre as suas partidas salvas.`);
  const [players, timeline] = await Promise.all([
    args.jogadores ?? true ? getMatchPlayers(match) : null,
    args.linha_do_tempo ?? true ? getMatchTimeline(match) : null,
  ]);
  const out = {
    partida: {
      ...matchSummary(match, user),
      dano_campeoes: match.damage,
      ouro: match.gold,
      sentinelas: match.wards_placed,
      itens: match.items_names.filter(Boolean),
      riot_match_id: match.riot_match_id,
    },
    jogadores: players
      ? players.ok
        ? players.data
        : { erro: players.reason, mensagem: "message" in players ? players.message : undefined }
      : undefined,
    linha_do_tempo: timeline ? (timeline.ok ? timeline.digest : { erro: timeline.reason, mensagem: timeline.message }) : undefined,
    analise_salva: match.analise,
  };
  return { ...out, nomes_dos_itens: await itemNames(out) };
}

// ---------- favoritos ----------

export const favoritesDescription = "Campeões favoritos do usuário por rota (os que entram no matchup).";

export async function favoritesByLane() {
  const [favs, champions] = await Promise.all([getFavorites(), getChampions()]);
  const byId = new Map(champions.map((c) => [c.id, c.name]));
  return Object.fromEntries(MY_POSITIONS.map((p) => [POSITION_LABEL[p], favs[p].map((id) => byId.get(id) ?? `#${id}`)]));
}

// ---------- matchup ----------

export const matchupInput = {
  rota: z.enum(POSITIONS).describe("top, jungle, mid, adc ou support"),
  adversario: z.string().optional().describe("Campeão adversário na rota (nome)"),
  aliado: z.string().optional().describe("Campeão aliado (nome)"),
  rota_aliado: z.enum(POSITIONS).optional().describe("Rota do aliado (padrão: a parceira da rota)"),
};
export const matchupDescription =
  "Ranqueia os favoritos da rota contra o adversário de rota e/ou junto com um aliado (dados do OP.GG). " +
  `Estimativa = vitória no confronto + vitória com o aliado − 50%; taxas com menos de ${MIN_SAMPLE} partidas não entram.`;

export async function matchupRanking(args: { rota: string; adversario?: string; aliado?: string; rota_aliado?: string }) {
  const { rota, adversario, aliado, rota_aliado } = args;
  if (!isPosition(rota)) throw new ToolError("Rota inválida.");
  const allyPosition =
    rota_aliado && isPosition(rota_aliado) && rota_aliado !== rota ? rota_aliado : DEFAULT_ALLY_POSITION[rota];
  const [favs, champions, opponent, ally] = await Promise.all([
    getFavorites(),
    getChampions(),
    adversario ? findChampion(adversario) : undefined,
    aliado ? findChampion(aliado) : undefined,
  ]);
  if (adversario && !opponent) throw new ToolError(`Campeão "${adversario}" não encontrado.`);
  if (aliado && !ally) throw new ToolError(`Campeão "${aliado}" não encontrado.`);
  const byId = new Map(champions.map((c) => [c.id, c]));
  const favorites = favs[rota].map((id) => byId.get(id)).filter((c): c is Champion => !!c);
  if (!favorites.length) throw new ToolError(`Sem favoritos em ${POSITION_LABEL[rota]}. Adicione no painel, em Favoritos.`);
  const { results } = await rankFavorites({
    position: rota,
    favorites,
    opponent: opponent ?? null,
    ally: ally ?? null,
    allyPosition,
  });
  return {
    rota: POSITION_LABEL[rota],
    adversario: opponent?.name ?? null,
    aliado: ally ? `${ally.name} (${POSITION_LABEL[allyPosition]})` : null,
    ranking: results.map((r) => ({
      campeao: r.champion.name,
      estimativa: pct(r.score),
      confronto: r.vs
        ? {
            vitoria: pct(r.vs.winRate),
            partidas: r.vs.play,
            vitoria_geral_na_rota: pct(r.vs.baseWinRate),
            dica: r.vs.tip,
            estilo: r.vs.playStyle,
          }
        : r.vsError
          ? { erro: r.vsError }
          : null,
      com_aliado: r.synergy ? { vitoria: pct(r.synergy.winRate), partidas: r.synergy.play, tier: r.synergy.tier } : null,
    })),
  };
}
