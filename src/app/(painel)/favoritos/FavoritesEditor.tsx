"use client";

import { useMemo, useState, useTransition } from "react";
import { ChampionPicker, TierBadge, iconUrl, type PickerData } from "@/components/ChampionPicker";
import { MY_POSITIONS, POSITION_LABEL } from "@/lib/config";
import type { Favorites } from "@/lib/favorites";
import type { Position } from "@/lib/opgg/api";
import { saveFavorites } from "./actions";

export function FavoritesEditor({ picker, initial }: { picker: PickerData; initial: Favorites }) {
  const [favorites, setFavorites] = useState<Favorites>(initial);
  const [saved, setSaved] = useState<Favorites>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const byId = useMemo(() => new Map(picker.champions.map((c) => [c.id, c])), [picker.champions]);
  const dirty = JSON.stringify(favorites) !== JSON.stringify(saved);
  const tierByRole = useMemo(() => {
    const out = {} as Record<Position, Map<number, number>>;
    for (const pos of MY_POSITIONS) out[pos] = new Map((picker.roles[pos] ?? []).map((r) => [r.id, r.tier]));
    return out;
  }, [picker.roles]);

  function add(pos: Position, id: number) {
    setFavorites((f) => (f[pos].includes(id) ? f : { ...f, [pos]: [...f[pos], id] }));
  }
  function remove(pos: Position, id: number) {
    setFavorites((f) => ({ ...f, [pos]: f[pos].filter((x) => x !== id) }));
  }
  function move(pos: Position, idx: number, dir: -1 | 1) {
    setFavorites((f) => {
      const list = [...f[pos]];
      const j = idx + dir;
      if (j < 0 || j >= list.length) return f;
      [list[idx], list[j]] = [list[j], list[idx]];
      return { ...f, [pos]: list };
    });
  }
  function save() {
    setError(null);
    startTransition(async () => {
      const r = await saveFavorites(favorites);
      if (r.ok) {
        setFavorites(r.favorites);
        setSaved(r.favorites);
      } else {
        setError(r.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {MY_POSITIONS.map((pos) => (
        <section key={pos} className="card p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-semibold">{POSITION_LABEL[pos]}</h2>
            <ChampionPicker
              data={picker}
              onSelect={(c) => c && add(pos, c.id)}
              defaultRole={pos}
              title={`Adicionar em ${POSITION_LABEL[pos]}`}
              disabledIds={new Set(favorites[pos])}
              triggerClassName="btn-ghost flex min-h-10 items-center gap-1.5 text-sm"
            >
              <span aria-hidden>+</span> Adicionar
            </ChampionPicker>
          </div>
          {favorites[pos].length === 0 ? (
            <p className="text-sm text-muted">Nenhum favorito nesta rota.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {favorites[pos].map((id, idx) => {
                const c = byId.get(id);
                if (!c) return null;
                return (
                  <li key={id} className="flex items-center gap-2 rounded-xl bg-surface-2 py-1 pl-1 pr-1">
                    <img src={iconUrl(picker.version, c.key)} alt="" width={32} height={32} className="rounded-lg" />
                    <span className="text-sm">{c.name}</span>
                    {tierByRole[pos].has(id) ? (
                      <TierBadge tier={tierByRole[pos].get(id)!} />
                    ) : (
                      <span
                        title="Fora da lista de meta do OP.GG nesta rota"
                        className="rounded px-1 text-[10px] font-semibold text-muted ring-1 ring-border"
                      >
                        –
                      </span>
                    )}
                    <div className="flex items-center text-muted">
                      <button
                        type="button"
                        onClick={() => move(pos, idx, -1)}
                        disabled={idx === 0}
                        className="grid size-9 place-items-center rounded-md text-base hover:bg-bg/50 hover:text-fg disabled:opacity-30"
                        aria-label={`Mover ${c.name} para a esquerda`}
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        onClick={() => move(pos, idx, 1)}
                        disabled={idx === favorites[pos].length - 1}
                        className="grid size-9 place-items-center rounded-md text-base hover:bg-bg/50 hover:text-fg disabled:opacity-30"
                        aria-label={`Mover ${c.name} para a direita`}
                      >
                        ›
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(pos, id)}
                        className="grid size-9 place-items-center rounded-md text-base hover:bg-bg/50 hover:text-loss"
                        aria-label={`Remover ${c.name}`}
                      >
                        ✕
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}

      <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] flex flex-wrap items-center justify-end gap-3 rounded-2xl bg-bg/80 p-2 backdrop-blur sm:bottom-4">
        {error && (
          <span role="alert" className="mr-auto text-sm text-loss">
            {error}
          </span>
        )}
        {!dirty && !pending && !error && <span className="text-sm text-muted">Tudo salvo</span>}
        <button
          type="button"
          onClick={() => setFavorites(saved)}
          disabled={!dirty || pending}
          className="btn-ghost disabled:opacity-40"
        >
          Desfazer
        </button>
        <button type="button" onClick={save} disabled={!dirty || pending} className="btn-primary">
          {pending ? "Salvando…" : "Salvar favoritos"}
        </button>
      </div>
    </div>
  );
}
