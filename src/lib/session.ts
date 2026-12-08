import "server-only";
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

/** User of the current request, or null (no cookie, bad token or user removed from the database). */
export const getSessionUser = cache(async (): Promise<User | null> => {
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
