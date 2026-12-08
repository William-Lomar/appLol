import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, readSessionToken } from "./auth";
import { ensureSchema, getSql } from "./db";

/** The logged-in user and the Riot account their panel shows. */
export type User = {
  username: string;
  gameName: string;
  tagLine: string;
  region: string;
};

export async function findUser(username: string): Promise<(User & { passwordHash: string }) | null> {
  await ensureSchema();
  const rows = (await getSql()`
    SELECT username, password_hash, riot_game_name, riot_tag_line, riot_region
    FROM users WHERE username = ${username}
  `) as { username: string; password_hash: string; riot_game_name: string; riot_tag_line: string; riot_region: string }[];
  const u = rows[0];
  if (!u) return null;
  return {
    username: u.username,
    passwordHash: u.password_hash,
    gameName: u.riot_game_name,
    tagLine: u.riot_tag_line,
    region: u.riot_region,
  };
}

/**
 * Requests that do not come from the browser (the MCP endpoint) authenticate with an API
 * token and run the shared code inside this context instead of reading the session cookie.
 */
const tokenUser = new AsyncLocalStorage<User>();

export function runAsUser<T>(user: User, fn: () => T): T {
  return tokenUser.run(user, fn);
}

/** User owning an API token (`Authorization: Bearer lolp_…`), or null. Only the token's SHA-256 is stored. */
export async function findUserByToken(token: string): Promise<User | null> {
  if (!token.startsWith("lolp_")) return null;
  await ensureSchema();
  const hash = createHash("sha256").update(token).digest("hex");
  const rows = (await getSql()`
    UPDATE api_tokens t SET last_used_at = now()
    FROM users u
    WHERE t.token_hash = ${hash} AND t.revoked_at IS NULL AND u.username = t.username
    RETURNING u.username, u.riot_game_name, u.riot_tag_line, u.riot_region
  `) as { username: string; riot_game_name: string; riot_tag_line: string; riot_region: string }[];
  const u = rows[0];
  return u ? { username: u.username, gameName: u.riot_game_name, tagLine: u.riot_tag_line, region: u.riot_region } : null;
}

/** User of the current request, or null (no cookie, bad token or user removed from the database). */
export const getSessionUser = cache(async (): Promise<User | null> => {
  const fromToken = tokenUser.getStore();
  if (fromToken) return fromToken;
  const username = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!username) return null;
  const u = await findUser(username);
  if (!u) return null;
  return { username: u.username, gameName: u.gameName, tagLine: u.tagLine, region: u.region };
});

/** Defense in depth: pages and actions check the session too, not only the proxy. */
export async function requireUser(): Promise<User> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}
