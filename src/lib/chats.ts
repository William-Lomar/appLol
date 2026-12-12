import "server-only";
import type { UIMessage } from "ai";
import { ensureSchema, getSql } from "./db";
import { getStoredMatch, type StoredMatch } from "./matches";
import { requireUser } from "./session";

/**
 * AI chat conversations, one per user and scope: "global" (the /ia page) or "partida:<match id>".
 * Messages are stored in the AI SDK UIMessage format (what useChat renders).
 */

export type ChatScope = { kind: "global" } | { kind: "partida"; match: StoredMatch };

export function matchScopeId(matchId: string) {
  return `partida:${matchId}`;
}

/** Parses a scope id and checks that a match scope is one of the user's matches. */
export async function resolveScope(id: string): Promise<ChatScope | null> {
  if (id === "global") return { kind: "global" };
  if (id.startsWith("partida:")) {
    const match = await getStoredMatch(id.slice("partida:".length));
    return match ? { kind: "partida", match } : null;
  }
  return null;
}

export async function loadChat(scope: string): Promise<UIMessage[]> {
  await ensureSchema();
  const rows = (await getSql()`
    SELECT messages FROM chats WHERE username = ${(await requireUser()).username} AND scope = ${scope}
  `) as { messages: UIMessage[] }[];
  return rows[0]?.messages ?? [];
}

export async function saveChat(scope: string, messages: UIMessage[]) {
  await ensureSchema();
  await getSql()`
    INSERT INTO chats (username, scope, messages, updated_at)
    VALUES (${(await requireUser()).username}, ${scope}, ${JSON.stringify(messages)}::jsonb, now())
    ON CONFLICT (username, scope) DO UPDATE SET messages = EXCLUDED.messages, updated_at = now()
  `;
}

export async function clearChat(scope: string) {
  await ensureSchema();
  await getSql()`DELETE FROM chats WHERE username = ${(await requireUser()).username} AND scope = ${scope}`;
}
