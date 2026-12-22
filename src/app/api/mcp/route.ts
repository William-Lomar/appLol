import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import {
  ToolError,
  favoritesByLane,
  favoritesDescription,
  listMatches,
  listMatchesDescription,
  listMatchesInput,
  matchDetail,
  matchDetailDescription,
  matchDetailInput,
  matchupDescription,
  matchupInput,
  matchupRanking,
} from "@/lib/assistant";
import { saveAnalysis } from "@/lib/matches";
import { applyMemoryActions, listMemory, memoryActionSchema, memoryForPrompt, memoryToolDescription } from "@/lib/memory";
import { findUserByToken, runAsUser, type User } from "@/lib/session";

/**
 * MCP server (Streamable HTTP, stateless) for Claude Code. Every request carries
 * `Authorization: Bearer lolp_…` (npm run usuario -- token <usuario>) and only sees that user's data.
 * The tools share their data code with the in-app chat (src/lib/assistant.ts).
 */

export const maxDuration = 60;

type Result = { content: { type: "text"; text: string }[]; isError?: boolean };

async function run(fn: () => Promise<unknown>): Promise<Result> {
  try {
    return { content: [{ type: "text", text: JSON.stringify(await fn(), null, 2) }] };
  } catch (e) {
    if (e instanceof ToolError) return { content: [{ type: "text", text: e.message }], isError: true };
    throw e;
  }
}

function buildServer(user: User) {
  const server = new McpServer({ name: "lol-painel", version: "1.2.0" });

  server.registerTool(
    "listar_partidas",
    {
      title: "Listar partidas",
      description: listMatchesDescription(user),
      inputSchema: listMatchesInput,
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    (args) => run(() => listMatches(args)),
  );

  server.registerTool(
    "detalhe_partida",
    { title: "Detalhe da partida", description: matchDetailDescription, inputSchema: matchDetailInput, annotations: { readOnlyHint: true } },
    (args) => run(() => matchDetail(args)),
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
    ({ id, markdown }) =>
      run(async () => {
        if (!(await saveAnalysis(id, markdown))) throw new ToolError(`Partida ${id} não encontrada entre as suas partidas salvas.`);
        return { ok: true, id, acao: markdown.trim() ? "salva" : "apagada" };
      }),
  );

  server.registerTool(
    "favoritos",
    { title: "Favoritos", description: favoritesDescription, annotations: { readOnlyHint: true } },
    () => run(favoritesByLane),
  );

  server.registerTool(
    "matchup",
    { title: "Matchup", description: matchupDescription, inputSchema: matchupInput, annotations: { readOnlyHint: true } },
    (args) => run(() => matchupRanking(args)),
  );

  server.registerTool(
    "memoria",
    {
      title: "Memória do jogador",
      description:
        "O que já se sabe sobre o jogador (pontos fortes e fracos, preferências, objetivos, observações), " +
        "compartilhado com a IA do painel. Leia antes de analisar para personalizar.",
      annotations: { readOnlyHint: true },
    },
    () => run(async () => ({ memoria: memoryForPrompt(await listMemory()) })),
  );

  server.registerTool(
    "atualizar_memoria",
    {
      title: "Atualizar memória",
      description: memoryToolDescription,
      inputSchema: { acoes: z.array(memoryActionSchema).min(1).max(10) },
      annotations: { readOnlyHint: false, destructiveHint: true },
    },
    ({ acoes }) => run(async () => ({ resultado: await applyMemoryActions(acoes) })),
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

// Only POST: Next answers 405 to GET and DELETE, which tells MCP clients there is no SSE stream or session here.
// Answering GET with a stream that closes at once makes them reconnect every second, burning invocations.
export { handle as POST };
