"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { notify } from "@/components/Toasts";

/** Game clock that keeps ticking between refreshes. */
export function LiveTimer({ startTime, length }: { startTime: number; length: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  if (!startTime) return <span className="text-muted">Carregando a partida…</span>;
  // Before hydration, show the length the server saw.
  const seconds = Math.max(0, now == null ? length : Math.floor((now - startTime) / 1000));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return (
    <span className="font-mono tabular-nums">
      {m}:{String(s).padStart(2, "0")}
    </span>
  );
}

/**
 * Manual refresh (with a toast), and — while waiting for a game to start — a quiet check
 * every 30 s so the page flips to the game on its own.
 */
export function RefreshButton({ autoEverySeconds }: { autoEverySeconds?: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const manual = useRef(false);

  useEffect(() => {
    if (pending || !manual.current) return;
    manual.current = false;
    notify("success", "Partida ao vivo atualizada", undefined, "ao-vivo-refresh");
  }, [pending]);

  useEffect(() => {
    if (!autoEverySeconds) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, autoEverySeconds * 1000);
    return () => clearInterval(t);
  }, [autoEverySeconds, router]);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        manual.current = true;
        startTransition(() => router.refresh());
      }}
      className="btn-ghost flex min-h-10 items-center gap-1.5 text-sm disabled:opacity-60"
    >
      <span aria-hidden className={pending ? "inline-block animate-spin" : ""}>
        ↻
      </span>
      {pending ? "Atualizando…" : "Atualizar"}
    </button>
  );
}

/** Look up someone else's game by Riot ID (Nome#TAG). */
export function PlayerSearch({ initial, isOther }: { initial: string; isOther: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const v = value.trim();
        if (v && !v.includes("#")) {
          notify("error", "Riot ID inválido", "Use o formato Nome#TAG, por exemplo Kuroi Washi#br1.");
          return;
        }
        router.push(v ? `/ao-vivo?jogador=${encodeURIComponent(v)}` : "/ao-vivo");
      }}
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Outro jogador: Nome#TAG"
        aria-label="Riot ID de outro jogador"
        className="input min-h-10 w-56 flex-1 text-sm sm:flex-none"
      />
      <button type="submit" className="btn-ghost min-h-10 text-sm">
        Buscar
      </button>
      {isOther && (
        <Link href="/ao-vivo" className="text-sm text-gold-strong hover:underline">
          Minha partida
        </Link>
      )}
    </form>
  );
}
