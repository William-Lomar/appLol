import "server-only";
import { z } from "zod";
import { ensureSchema, getSql } from "./db";
import { requireUser } from "./session";

/**
 * What the AI knows about the player across conversations: short notes by category,
 * written by the AI (tool or summary of a conversation being reset) or by the user.
 */

import { MEMORY_CATEGORIES, MEMORY_LABEL, type MemoryItem } from "./memory-labels";

export { MEMORY_CATEGORIES, MEMORY_LABEL, type MemoryCategory, type MemoryItem } from "./memory-labels";

/** Keeps the prompt small: beyond this the AI must merge or drop notes. */
export const MEMORY_LIMIT = 60;
const MAX_TEXT = 300;

async function owner() {
  return (await requireUser()).username;
}

export async function listMemory(): Promise<MemoryItem[]> {
  await ensureSchema();
  return (await getSql()`
    SELECT id, categoria, texto, updated_at AS atualizada_em FROM player_memory
    WHERE username = ${await owner()} ORDER BY categoria, id
  `) as MemoryItem[];
}

/** One change to the memory. Fields not used by the action are null (OpenAI strict schemas). */
export const memoryActionSchema = z.object({
  acao: z.enum(["adicionar", "editar", "remover"]),
  id: z.number().int().nullable().describe("id do item (editar/remover); null para adicionar"),
  categoria: z.enum(MEMORY_CATEGORIES).nullable().describe("categoria (adicionar; opcional ao editar)"),
  texto: z.string().nullable().describe("texto curto, uma ideia por item (adicionar/editar)"),
});
export type MemoryAction = z.infer<typeof memoryActionSchema>;

/** Applies the changes in order; returns what happened to each (errors do not stop the rest). */
export async function applyMemoryActions(actions: MemoryAction[]) {
  await ensureSchema();
  const sql = getSql();
  const user = await owner();
  const results: string[] = [];
  for (const a of actions) {
    const texto = a.texto?.trim().slice(0, MAX_TEXT) || null;
    if (a.acao === "adicionar") {
      if (!texto || !a.categoria) {
        results.push("ignorado: adicionar precisa de categoria e texto");
        continue;
      }
      const [{ n }] = (await sql`SELECT count(*)::int AS n FROM player_memory WHERE username = ${user}`) as { n: number }[];
      if (n >= MEMORY_LIMIT) {
        results.push(`ignorado: memória cheia (${MEMORY_LIMIT} itens); edite ou remova itens antes`);
        continue;
      }
      const [row] = (await sql`
        INSERT INTO player_memory (username, categoria, texto) VALUES (${user}, ${a.categoria}, ${texto}) RETURNING id
      `) as { id: number }[];
      results.push(`adicionado #${row.id}`);
    } else if (a.acao === "editar") {
      if (a.id == null || (!texto && !a.categoria)) {
        results.push("ignorado: editar precisa de id e texto ou categoria");
        continue;
      }
      const rows = await sql`
        UPDATE player_memory SET texto = COALESCE(${texto}, texto), categoria = COALESCE(${a.categoria}, categoria), updated_at = now()
        WHERE username = ${user} AND id = ${a.id} RETURNING id
      `;
      results.push(rows.length ? `editado #${a.id}` : `não encontrado #${a.id}`);
    } else {
      if (a.id == null) {
        results.push("ignorado: remover precisa de id");
        continue;
      }
      const rows = await sql`DELETE FROM player_memory WHERE username = ${user} AND id = ${a.id} RETURNING id`;
      results.push(rows.length ? `removido #${a.id}` : `não encontrado #${a.id}`);
    }
  }
  return results;
}

/** The memory as text for the system prompt (with ids, so the AI can edit or remove items). */
export function memoryForPrompt(items: MemoryItem[]) {
  if (!items.length) return "(vazia: ainda não há nada salvo sobre o jogador)";
  return MEMORY_CATEGORIES.map((c) => {
    const list = items.filter((i) => i.categoria === c);
    return list.length ? `${MEMORY_LABEL[c]}:\n${list.map((i) => `- #${i.id} ${i.texto}`).join("\n")}` : null;
  })
    .filter(Boolean)
    .join("\n");
}

export const memoryToolDescription =
  "Atualiza a memória permanente sobre o jogador (vale para todas as conversas, inclusive futuras). " +
  "Use quando aprender algo duradouro: ponto forte ou fraco recorrente, preferência (rotas, campeões, estilo), " +
  "objetivo, ou uma observação útil para próximas análises. Não guarde detalhes de uma partida só. " +
  "Prefira editar ou juntar itens existentes a criar duplicados; remova o que ficou desatualizado. " +
  "Diga ao usuário, em poucas palavras, o que você guardou.";
