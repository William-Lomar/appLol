"use client";

import { useActionState, useEffect } from "react";
import { notify } from "@/components/Toasts";
import { login, type LoginState } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});

  useEffect(() => {
    if (state.error) notify("error", "Não foi possível entrar", state.error, `login-${state.at}`);
  }, [state.error, state.at]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next ?? "/"} />
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted">Usuário</span>
        <input
          name="username"
          autoComplete="username"
          required
          className="input"
          defaultValue={state.username}
          key={state.username}
          autoFocus={!state.username}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted">Senha</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus={!!state.username}
          required
          className="input"
        />
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-loss">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn-primary mt-2">
        {pending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
