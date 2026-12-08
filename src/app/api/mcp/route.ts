import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { ALL_POSITIONS, MY_POSITIONS, POSITION_LABEL, isPosition, opggMatchUrl } from "@/lib/config";
import { getItems } from "@/lib/ddragon";
import { getFavorites } from "@/lib/favorites";
import { QUEUE_LABEL } from "@/lib/format";
import { DEFAULT_ALLY_POSITION, MIN_SAMPLE, rankFavorites } from "@/lib/matchup";
import { getStoredMatch, listStoredMatches, saveAnalysis, syncMatches, type StoredMatch } from "@/lib/matches";
import { findChampion, getChampions, type Champion } from "@/lib/opgg/api";
import { getMatchPlayers } from "@/lib/players";
import { findUserByToken, runAsUser, type User } from "@/lib/session";
import { getMatchTimeline } from "@/lib/timeline";

/**
 * MCP server (Streamable HTTP, stateless) for Claude Code. Every request carries
 * `Authorization: Bearer lolp_…` (npm run usuario -- token <usuario>) and only sees that user's data.
 */

export const maxDuration = 60;

const POSITIONS = ALL_POSITIONS as [string, ...string[]];

function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

function pct(v: number | null | undefined) {
  return v == null ? null : `${(v * 100).toFixed(1)}%`;
}

function matchSummary(m: StoredMatch, user: User) {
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

/** Adds item names next to every item id found in the value (keys "itemId" and "items"). */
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

function buildServer(user: User) {
  const server = new McpServer({ name: "lol-painel", version: "1.0.0" });

  server.registerTool(
    "listar_partidas",
    {
      title: "Listar partidas",
      description:
        `Partidas salvas de ${user.gameName}#${user.tagLine} (mais recentes primeiro). ` +
        "Use o id retornado em detalhe_partida e salvar_analise.",
      inputSchema: {
        fila: z.enum(["SOLORANKED", "FLEXRANKED", "NORMAL", "ARAM"]).optional().describe("Filtra pela fila"),
        analise: z.enum(["com", "sem"]).optional().describe("Só partidas com ou sem análise"),
        limite: z.number().int().min(1).max(100).default(15),
        sincronizar: z.boolean().default(true).describe("Busca partidas novas no OP.GG antes de listar"),
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    async ({ fila, analise, limite, sincronizar }) => {
      let novas = 0;
      if (sincronizar) novas = (await syncMatches().catch(() => ({ stored: 0 }))).stored;
      let list = await listStoredMatches();
      if (fila) list = list.filter((m) => m.game_type === fila);
      if (analise) list = list.filter((m) => !!m.analise?.trim() === (analise === "com"));
      return json({ conta: `${user.gameName}#${user.tagLine}`, novas_sincronizadas: novas, partidas: list.slice(0, limite).map((m) => matchSummary(m, user)) });
    },
  );

  server.registerTool(
    "detalhe_partida",
    {
      title: "Detalhe da partida",
      description:
        "Tudo para analisar uma partida: estatísticas, itens, os 10 jogadores com elo atual (API da Riot) e a " +
        "linha do tempo minuto a minuto (ouro/CS/nível contra o oponente de rota, mortes com local, gank e itens " +
        "dos jogadores da rota, abates e ordem de itens). Inclui a análise já salva, se houver.",
      inputSchema: {
        id: z.string().describe("id da partida (de listar_partidas)"),
        jogadores: z.boolean().default(true),
        linha_do_tempo: z.boolean().default(true),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ id, jogadores, linha_do_tempo }) => {
      const match = await getStoredMatch(id);
      if (!match) return fail(`Partida ${id} não encontrada entre as suas partidas salvas.`);
      const [players, timeline] = await Promise.all([
        jogadores ? getMatchPlayers(match) : null,
        linha_do_tempo ? getMatchTimeline(match) : null,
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
        jogadores: players ? (players.ok ? players.data : { erro: players.reason, mensagem: "message" in players ? players.message : undefined }) : undefined,
        linha_do_tempo: timeline ? (timeline.ok ? timeline.digest : { erro: timeline.reason, mensagem: timeline.message }) : undefined,
        analise_salva: match.analise,
      };
      return json({ ...out, nomes_dos_itens: await itemNames(out) });
    },
  );

  server.registerTool(
    "salvar_analise",
    {
      title: "Salvar análise",
      description:
        "Grava a análise da partida em Markdown (substitui a anterior). Ela aparece na página da partida no LoL Painel. " +
        "Envie texto vazio para apagar a análise.",
      inputSchema: {
        id: z.string().describe("id da partida"),
        markdown: z.string().max(50_000).describe("Análise em Markdown (GFM); vazio apaga"),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ id, markdown }) => {
      const ok = await saveAnalysis(id, markdown);
      if (!ok) return fail(`Partida ${id} não encontrada entre as suas partidas salvas.`);
      return json({ ok: true, id, acao: markdown.trim() ? "salva" : "apagada" });
    },
  );

  server.registerTool(
    "favoritos",
    {
      title: "Favoritos",
      description: "Campeões favoritos do usuário por rota (os que entram no matchup).",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const [favs, champions] = await Promise.all([getFavorites(), getChampions()]);
      const byId = new Map(champions.map((c) => [c.id, c.name]));
      return json(
        Object.fromEntries(MY_POSITIONS.map((p) => [POSITION_LABEL[p], favs[p].map((id) => byId.get(id) ?? `#${id}`)])),
      );
    },
  );

  server.registerTool(
    "matchup",
    {
      title: "Matchup",
      description:
        "Ranqueia os favoritos da rota contra o adversário de rota e/ou junto com um aliado (dados do OP.GG). " +
        `Estimativa = vitória no confronto + vitória com o aliado − 50%; taxas com menos de ${MIN_SAMPLE} partidas não entram.`,
      inputSchema: {
        rota: z.enum(POSITIONS).describe("top, jungle, mid, adc ou support"),
        adversario: z.string().optional().describe("Campeão adversário na rota (nome)"),
        aliado: z.string().optional().describe("Campeão aliado (nome)"),
        rota_aliado: z.enum(POSITIONS).optional().describe("Rota do aliado (padrão: a parceira da rota)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ rota, adversario, aliado, rota_aliado }) => {
      if (!isPosition(rota)) return fail("Rota inválida.");
      const allyPosition = rota_aliado && isPosition(rota_aliado) && rota_aliado !== rota ? rota_aliado : DEFAULT_ALLY_POSITION[rota];
      const [favs, champions, opponent, ally] = await Promise.all([
        getFavorites(),
        getChampions(),
        adversario ? findChampion(adversario) : undefined,
        aliado ? findChampion(aliado) : undefined,
      ]);
      if (adversario && !opponent) return fail(`Campeão "${adversario}" não encontrado.`);
      if (aliado && !ally) return fail(`Campeão "${aliado}" não encontrado.`);
      const byId = new Map(champions.map((c) => [c.id, c]));
      const favorites = favs[rota].map((id) => byId.get(id)).filter((c): c is Champion => !!c);
      if (!favorites.length) return fail(`Sem favoritos em ${POSITION_LABEL[rota]}. Adicione no painel, em Favoritos.`);
      const { results } = await rankFavorites({ position: rota, favorites, opponent: opponent ?? null, ally: ally ?? null, allyPosition });
      return json({
        rota: POSITION_LABEL[rota],
        adversario: opponent?.name ?? null,
        aliado: ally ? `${ally.name} (${POSITION_LABEL[allyPosition]})` : null,
        ranking: results.map((r) => ({
          campeao: r.champion.name,
          estimativa: pct(r.score),
          confronto: r.vs
            ? { vitoria: pct(r.vs.winRate), partidas: r.vs.play, vitoria_geral_na_rota: pct(r.vs.baseWinRate), dica: r.vs.tip, estilo: r.vs.playStyle }
            : r.vsError
              ? { erro: r.vsError }
              : null,
          com_aliado: r.synergy ? { vitoria: pct(r.synergy.winRate), partidas: r.synergy.play, tier: r.synergy.tier } : null,
        })),
      });
    },
  );

  return server;
}

async function handle(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.match(/^Bearer\s+(\S+)$/i)?.[1];
  const user = token ? await findUserByToken(token).catch(() => null) : null;
  if (!user) {
    return Response.json(
      { error: "unauthorized", message: "Envie Authorization: Bearer <token> (npm run usuario -- token <usuario>)." },
      { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="lol-painel"' } },
    );
  }

  return runAsUser(user, async () => {
    const server = buildServer(user);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(request);
    } finally {
      await server.close();
    }
  });
}

export { handle as GET, handle as POST, handle as DELETE };
