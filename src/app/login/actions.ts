"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, SESSION_DAYS, createSessionToken } from "@/lib/auth";
import { setFlash } from "@/lib/flash";
import { DUMMY_HASH, verifyPassword } from "@/lib/password";
import { findUser } from "@/lib/session";

export type LoginState = { error?: string; username?: string; at?: number };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  let user;
  try {
    user = username ? await findUser(username) : null;
  } catch (e) {
    console.error("login", e);
    return { error: "Não foi possível consultar o banco de dados.", username, at: Date.now() };
  }
  // Always hash, even for an unknown user, so the response time does not reveal it.
  const passOk = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !passOk) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return { error: "Usuário ou senha incorretos.", username, at: Date.now() };
  }

  const token = await createSessionToken(user.username);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });

  await setFlash("success", "Login realizado", `Bem-vindo, ${user.username}.`);
  const next = String(formData.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  await setFlash("success", "Você saiu da conta");
  redirect("/login");
}
