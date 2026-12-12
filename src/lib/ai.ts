import "server-only";
import { openai } from "@ai-sdk/openai";
import { Output, generateText, isTextUIPart, type UIMessage } from "ai";
import { z } from "zod";
import { applyMemoryActions, listMemory, memoryActionSchema, memoryForPrompt } from "./memory";

/** Model id from OPENAI_MODEL; default is GPT-6 Luna, OpenAI's low-cost model. */
export const AI_MODEL_ID = process.env.OPENAI_MODEL || "gpt-6-luna";

export function aiModel() {
  return openai(AI_MODEL_ID);
}

export function hasAiKey() {
  return !!process.env.OPENAI_API_KEY;
}

/** The visible text of a conversation (tool results left out: they are large and already summarized in the answers). */
function transcript(messages: UIMessage[]) {
  return messages
    .map((m) => {
      const text = m.parts.filter(isTextUIPart).map((p) => p.text.trim()).filter(Boolean).join("\n");
      return text ? `${m.role === "user" ? "JOGADOR" : "IA"}: ${text}` : null;
    })
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Before a conversation is deleted, keeps what is worth remembering about the player.
 * Returns how many memory changes were applied.
 */
export async function summarizeIntoMemory(messages: UIMessage[]): Promise<number> {
  const text = transcript(messages);
  if (!text || messages.length < 2) return 0;
  const memory = await listMemory();
  const { output } = await generateText({
    model: aiModel(),
    system: [
      "Você mantém a memória permanente de um jogador de League of Legends, usada por um analista de IA em conversas futuras.",
      "Leia a conversa que vai ser apagada e devolva as mudanças na memória: só fatos duradouros sobre o jogador " +
        "(pontos fortes e fracos recorrentes, preferências de rota/campeão/estilo, objetivos, observações úteis).",
      "Não guarde detalhes de uma única partida, a não ser que revelem um padrão. Textos curtos, uma ideia por item, em português.",
      "Prefira editar ou juntar itens existentes a duplicar; remova o que a conversa mostrou estar errado ou superado.",
      "Se nada merecer ser guardado, devolva a lista vazia.",
      "",
      "MEMÓRIA ATUAL:",
      memoryForPrompt(memory),
    ].join("\n"),
    prompt: `CONVERSA:\n\n${text.slice(-60_000)}`,
    output: Output.object({ schema: z.object({ acoes: z.array(memoryActionSchema).max(15) }) }),
  });
  if (!output.acoes.length) return 0;
  const results = await applyMemoryActions(output.acoes);
  return results.filter((r) => !r.startsWith("ignorado") && !r.startsWith("não encontrado")).length;
}
