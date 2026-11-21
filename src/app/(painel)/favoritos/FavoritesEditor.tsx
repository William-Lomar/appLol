"use client";

import { useMemo, useState, useTransition } from "react";
import { MY_POSITIONS, POSITION_LABEL } from "@/lib/config";
import type { Favorites } from "@/lib/favorites";
import type { Position } from "@/lib/opgg/api";
import { saveFavorites } from "./actions";

type Champ = { id: number; key: string; name: string };

export function FavoritesEditor({
  champions,
  version,
  initial,
}: {
  champions: Champ[];
  version: string;
  initial: Favorites;
}) {
  const [favorites, setFavorites] = useState<Favorites>(initial);
  const [saved, setSaved] = useState<Favorites>(initial);
  const [pending, startTransition] = useTransition();
  const byId = useMemo(() => new Map(champions.map((c) => [c.id, c])), [champions]);
  const dirty = JSON.stringify(favorites) !== JSON.stringify(saved);

  function add(pos: Position, champ: Champ) {
    setFavorites((f) => (f[pos].includes(champ.id) ? f : { ...f, [pos]: [...f[pos], champ.id] }));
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
    startTransition(async () => {
      await saveFavorites(favorites);
      setSaved(favorites);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <datalist id="champions">
        {champions.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>

      {MY_POSITIONS.map((pos) => (
        <section key={pos} className="card p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-semibold">{POSITION_LABEL[pos]}</h2>
            <AddChampion
              champions={champions}
              onAdd={(c) => add(pos, c)}
              label={`Adicionar campeão em ${POSITION_LABEL[pos]}`}
            />
          </div>
          {favorites[pos].length === 0 ? (
            <p className="text-sm text-muted">Nenhum favorito nesta rota.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {favorites[pos].map((id, idx) => {
                const c = byId.get(id);
                if (!c) return null;
                return (
                  <li key={id} className="flex items-center gap-2 rounded-xl bg-surface-2 py-1 pl-1 pr-2">
                    <img
                      src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${c.key}.png`}
                      alt=""
                      width={32}
                      height={32}
                      className="rounded-lg"
                    />
                    <span className="text-sm">{c.name}</span>
                    <div className="flex items-center text-muted">
                      <button
                        type="button"
                        onClick={() => move(pos, idx, -1)}
                        disabled={idx === 0}
                        className="px-1 hover:text-fg disabled:opacity-30"
                        aria-label={`Mover ${c.name} para a esquerda`}
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        onClick={() => move(pos, idx, 1)}
                        disabled={idx === favorites[pos].length - 1}
                        className="px-1 hover:text-fg disabled:opacity-30"
                        aria-label={`Mover ${c.name} para a direita`}
                      >
                        ›
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(pos, id)}
                        className="px-1 hover:text-loss"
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

      <div className="sticky bottom-4 flex items-center justify-end gap-3">
        {!dirty && !pending && <span className="text-sm text-muted">Tudo salvo</span>}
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

function AddChampion({
  champions,
  onAdd,
  label,
}: {
  champions: Champ[];
  onAdd: (c: Champ) => void;
  label: string;
}) {
  const [value, setValue] = useState("");
  function submit() {
    const v = value.trim().toLowerCase();
    const c =
      champions.find((x) => x.name.toLowerCase() === v) ??
      champions.find((x) => x.name.toLowerCase().startsWith(v));
    if (v && c) {
      onAdd(c);
      setValue("");
    }
  }
  return (
    <div className="flex w-full max-w-64 gap-2">
      <input
        list="champions"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Adicionar campeão"
        aria-label={label}
        className="input py-1.5 text-sm"
      />
      <button type="button" onClick={submit} className="btn-ghost py-1.5 text-sm">
        +
      </button>
    </div>
  );
}
