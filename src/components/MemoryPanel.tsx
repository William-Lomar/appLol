"use client";

import { useState, useTransition } from "react";
import { editMemory } from "@/app/(painel)/chat-actions";
import { MEMORY_CATEGORIES, MEMORY_LABEL, type MemoryCategory, type MemoryItem } from "@/lib/memory-labels";
import { notify } from "./Toasts";

/** What the AI remembers about the player: grouped notes, removable, plus a manual "add" form. */
export function MemoryPanel({ items }: { items: MemoryItem[] }) {
  const [pending, start] = useTransition();
  const [categoria, setCategoria] = useState<MemoryCategory>("forte");
  const [texto, setTexto] = useState("");

  function remove(item: MemoryItem) {
    start(async () => {
      const r = await editMemory({ acao: "remover", id: item.id }).catch(() => ({ ok: false as const, error: "Sem conexão." }));
      if (r.ok) notify("success", "Item removido da memória", item.texto);
      else notify("error", "Não foi possível remover", r.error);
    });
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t) return;
    start(async () => {
      const r = await editMemory({ acao: "adicionar", categoria, texto: t }).catch(() => ({
        ok: false as const,
        error: "Sem conexão.",
      }));
      if (r.ok) {
        setTexto("");
        notify("success", "Guardado na memória", t);
      } else notify("error", "Não foi possível guardar", r.error);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {items.length === 0 ? (
        <p className="text-sm text-muted">
          Ainda vazia. A IA guarda aqui o que aprende sobre você nas conversas, e resume cada conversa antes de apagá-la em
          “Nova conversa”.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {MEMORY_CATEGORIES.map((c) => {
            const list = items.filter((i) => i.categoria === c);
            if (!list.length) return null;
            return (
              <div key={c}>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-gold">{MEMORY_LABEL[c]}</h3>
                <ul className="flex flex-col gap-1">
                  {list.map((i) => (
                    <li key={i.id} className="group flex items-start gap-2 rounded-lg bg-surface-2 px-3 py-1.5 text-sm">
                      <span className="flex-1">{i.texto}</span>
                      <button
                        type="button"
                        onClick={() => remove(i)}
                        disabled={pending}
                        aria-label={`Esquecer: ${i.texto}`}
                        title="Esquecer"
                        className="-mr-1 shrink-0 px-1 text-muted hover:text-loss"
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <select
          value={categoria}
          onChange={(e) => setCategoria(e.target.value as MemoryCategory)}
          className="input"
          aria-label="Categoria"
        >
          {MEMORY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {MEMORY_LABEL[c]}
            </option>
          ))}
        </select>
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={300}
          placeholder="Ex.: quero subir de elo jogando de ADC"
          className="input min-w-0 flex-1"
          aria-label="Novo item da memória"
        />
        <button type="submit" disabled={pending || !texto.trim()} className="btn-primary">
          Adicionar
        </button>
      </form>
    </div>
  );
}
