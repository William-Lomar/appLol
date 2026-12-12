import {
  convertToModelMessages,
  createIdGenerator,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  tool,
  validateUIMessages,
  type UIMessage,
} from "ai";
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
  matchSummary,
  matchupDescription,
  matchupInput,
  matchupRanking,
} from "@/lib/assistant";
import { aiModel, hasAiKey } from "@/lib/ai";
import { loadChat, resolveScope, saveChat, type ChatScope } from "@/lib/chats";
import { applyMemoryActions, listMemory, memoryActionSchema, memoryForPrompt, memoryToolDescription, type MemoryItem } from "@/lib/memory";
import { getSessionUser, runAsUser, type User } from "@/lib/session";

/**
 * In-app AI chat (OpenAI via the AI SDK). The client sends only its last message; the
 * conversation is loaded from and saved to the chats table. Tools are the same as the MCP's.
 */

export const maxDuration = 120;


/** Tool errors go back to the model as text instead of failing the request. */
async function safe<T>(fn: () => Promise<T>): Promise<T | { erro: string }> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ToolError) return { erro: e.message };
    throw e;
  }
}

function buildTools(user: User) {
  return {
    listar_partidas: tool({
      description: listMatchesDescription(user),
      inputSchema: z.object(listMatchesInput),
      execute: (args) => safe(() => listMatches(args)),
    }),
    detalhe_partida: tool({
      description: matchDetailDescription,
      inputSchema: z.object(matchDetailInput),
      execute: (args) => safe(() => matchDetail(args)),
    }),
    favoritos: tool({
      description: favoritesDescription,
      inputSchema: z.object({}),
      execute: () => safe(favoritesByLane),
    }),
    matchup: tool({
      description: matchupDescription,
      inputSchema: z.object(matchupInput),
      execute: (args) => safe(() => matchupRanking(args)),
    }),
    atualizar_memoria: tool({
      description: memoryToolDescription,
      inputSchema: z.object({ acoes: z.array(memoryActionSchema).min(1).max(10) }),
      execute: async ({ acoes }) => ({ resultado: await applyMemoryActions(acoes) }),
    }),
    // Not saved here: the chat shows the text with a "Salvar como análise" button the user confirms.
    propor_analise: tool({
      description:
        "Propõe a análise escrita de uma partida, em Markdown, para o usuário salvar no painel. Use só quando ele pedir " +
        "para escrever ou salvar a análise. O texto NÃO é salvo até ele clicar em salvar; não repita o texto na resposta.",
      inputSchema: z.object({
        id: z.string().describe("id da partida"),
        markdown: z.string().max(50_000).describe("Análise completa em Markdown (GFM)"),
      }),
      execute: async ({ id, markdown }) => ({ id, markdown, status: "aguardando confirmação do usuário" }),
    }),
  };
}

function systemPrompt(user: User, scope: ChatScope, memory: MemoryItem[]) {
  const base = [
    `Você é o analista do LoL Painel, um painel de League of Legends do jogador ${user.gameName}#${user.tagLine} (região ${user.region}).`,
    "Responda em português do Brasil, direto e prático, como um coach: diga o que aconteceu, por quê, e o que fazer diferente.",
    "Baseie-se nos dados das ferramentas (partidas salvas, linha do tempo da API da Riot, OP.GG); não invente números. " +
      "Se faltar dado, diga isso. Cite minutos e valores concretos (ouro, CS, mortes) quando ajudarem.",
    "Use Markdown curto: títulos pequenos, listas e tabelas só quando deixarem mais claro.",
    "Para gravar uma análise no painel, use propor_analise; o usuário confirma com um botão.",
    "",
    "MEMÓRIA DO JOGADOR (salva entre conversas; use para personalizar e não repetir perguntas; " +
      "atualize com atualizar_memoria quando aprender algo duradouro ou quando um item ficar desatualizado):",
    memoryForPrompt(memory),
    "",
  ];
  if (scope.kind === "partida") {
    base.push(
      "Esta conversa é sobre UMA partida específica. Resumo dela:",
      JSON.stringify(matchSummary(scope.match, user)),
      `Antes de analisar, chame detalhe_partida com id "${scope.match.id}" para ver jogadores e linha do tempo. ` +
        "Pode consultar outras partidas para comparar, mas o foco é esta.",
    );
  } else {
    base.push(
      "Esta é a conversa geral: visão ampla do desempenho (tendências, campeões, rotas, filas, erros recorrentes). " +
        "Use listar_partidas para ver o histórico e detalhe_partida nas partidas que precisar aprofundar.",
    );
  }
  return base.join("\n");
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Sessão expirada. Entre de novo." }, { status: 401 });
  if (!hasAiKey()) {
    return Response.json({ error: "OPENAI_API_KEY não está configurada no servidor." }, { status: 503 });
  }

  const { id, message } = (await req.json()) as { id: string; message: UIMessage };
  const scope = await resolveScope(String(id ?? ""));
  if (!scope) return Response.json({ error: "Conversa não encontrada." }, { status: 404 });

  // Tools and onEnd run while streaming: give them the user through the token context, not the cookie.
  return runAsUser(user, () => respond(user, id, scope, message));
}

async function respond(user: User, id: string, scope: ChatScope, message: UIMessage) {
  const tools = buildTools(user);
  const messages = await validateUIMessages({ messages: [...(await loadChat(id)), message], tools });

  const result = streamText({
    model: aiModel(),
    system: systemPrompt(user, scope, await listMemory()),
    messages: await convertToModelMessages(messages),
    tools,
    stopWhen: isStepCount(12),
  });
  // Finish (and save) even if the browser disconnects mid-answer.
  result.consumeStream();

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
      generateMessageId: createIdGenerator({ prefix: "msg", size: 16 }),
      onEnd: async ({ messages }) => {
        await saveChat(id, messages);
      },
    }),
  });
}
