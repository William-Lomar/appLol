"use server";

import { revalidatePath } from "next/cache";
import { hasAiKey, summarizeIntoMemory } from "@/lib/ai";
import { clearChat, loadChat, resolveScope } from "@/lib/chats";
import { saveAnalysis } from "@/lib/matches";
import { applyMemoryActions, type MemoryCategory } from "@/lib/memory";
import { requireUser } from "@/lib/session";

type Result = { ok: true } | { ok: false; error: string };
type ResetResult = { ok: true; remembered: number } | { ok: false; error: string; canForce?: boolean };

/** "Salvar como análise" in the chat: the user confirms the text the AI proposed. */
export async function saveProposedAnalysis(matchId: string, markdown: string): Promise<Result> {
  await requireUser();
  try {
    if (!(await saveAnalysis(matchId, markdown))) return { ok: false, error: "Partida não encontrada." };
    revalidatePath(`/partidas/${encodeURIComponent(matchId)}`);
    revalidatePath("/partidas");
    return { ok: true };
  } catch (e) {
    console.error("saveProposedAnalysis", e);
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * "Nova conversa": first keeps what is worth remembering about the player (memory),
 * then forgets the stored messages. If the summary fails nothing is deleted, unless `force`.
 */
export async function resetChat(scope: string, force = false): Promise<ResetResult> {
  await requireUser();
  try {
    if (!(await resolveScope(scope))) return { ok: false, error: "Conversa não encontrada." };
    let remembered = 0;
    if (!force) {
      try {
        if (!hasAiKey()) throw new Error("OPENAI_API_KEY não está configurada.");
        remembered = await summarizeIntoMemory(await loadChat(scope));
      } catch (e) {
        console.error("summarizeIntoMemory", e);
        const msg = e instanceof Error ? e.message : String(e);
        return { ok: false, canForce: true, error: `Não consegui guardar a conversa na memória (${msg}). Nada foi apagado.` };
      }
    }
    await clearChat(scope);
    revalidatePath("/ia");
    return { ok: true, remembered };
  } catch (e) {
    console.error("resetChat", e);
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Memory panel on /ia: the user adds or removes notes by hand. */
export async function editMemory(
  action: { acao: "adicionar"; categoria: MemoryCategory; texto: string } | { acao: "remover"; id: number },
): Promise<Result> {
  await requireUser();
  try {
    const [r] = await applyMemoryActions([
      action.acao === "adicionar"
        ? { acao: "adicionar", id: null, categoria: action.categoria, texto: action.texto }
        : { acao: "remover", id: action.id, categoria: null, texto: null },
    ]);
    if (r.startsWith("ignorado") || r.startsWith("não encontrado")) return { ok: false, error: r };
    revalidatePath("/ia");
    return { ok: true };
  } catch (e) {
    console.error("editMemory", e);
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
