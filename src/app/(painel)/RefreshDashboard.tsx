"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { notify } from "@/components/Toasts";
import { refreshDashboard } from "./actions";

/** Fetches the profile and latest games from OP.GG again, skipping the 5-minute cache. */
export function RefreshDashboard() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          try {
            const r = await refreshDashboard();
            if (!r.ok) {
              notify("error", "Erro ao atualizar o painel", r.error, "dashboard-refresh");
              return;
            }
            router.refresh();
            notify("success", "Painel atualizado", "Perfil e partidas recarregados do OP.GG.", "dashboard-refresh");
          } catch (e) {
            notify(
              "error",
              "Erro ao atualizar o painel",
              e instanceof Error ? e.message : String(e),
              "dashboard-refresh",
            );
          }
        })
      }
      className="btn-ghost flex min-h-10 items-center gap-1.5 text-sm disabled:opacity-60"
    >
      <span aria-hidden className={pending ? "inline-block animate-spin" : ""}>
        ↻
      </span>
      {pending ? "Atualizando…" : "Atualizar"}
    </button>
  );
}
