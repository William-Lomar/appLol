"use client";

import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChampionPicker, TierBadge, iconUrl, type PickerData } from "@/components/ChampionPicker";
import { LaneIcon } from "@/components/Lane";
import { notify } from "@/components/Toasts";
import { MY_POSITIONS, POSITION_LABEL } from "@/lib/config";
import type { Favorites } from "@/lib/favorites";
import type { Position } from "@/lib/opgg/api";
import { saveFavorites } from "./actions";

type SaveState = "saved" | "pending" | "saving" | "error";
const SAVE_DELAY_MS = 500;

export function FavoritesEditor({ picker, initial }: { picker: PickerData; initial: Favorites }) {
  const [favorites, setFavorites] = useState<Favorites>(initial);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [error, setError] = useState<string | null>(null);
  const byId = useMemo(() => new Map(picker.champions.map((c) => [c.id, c])), [picker.champions]);
  const tierByRole = useMemo(() => {
    const out = {} as Record<Position, Map<number, number>>;
    for (const pos of MY_POSITIONS) out[pos] = new Map((picker.roles[pos] ?? []).map((r) => [r.id, r.tier]));
    return out;
  }, [picker.roles]);

  // ---- Auto-save: every change is saved shortly after the last edit. ----
  const latest = useRef(favorites);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const id = ++requestId.current;
    setSaveState("saving");
    const r = await saveFavorites(latest.current).catch(() => ({ ok: false as const, error: "Sem conexão." }));
    if (id !== requestId.current) return; // a newer save is on its way
    if (r.ok) {
      setSaveState("saved");
      setError(null);
      notify("success", "Favoritos salvos", undefined, "favoritos-save");
    } else {
      setSaveState("error");
      setError(r.error);
      notify("error", "Erro ao salvar favoritos", r.error, "favoritos-save");
    }
  }, []);

  const update = useCallback(
    (fn: (f: Favorites) => Favorites) => {
      const next = fn(latest.current);
      if (next === latest.current) return;
      latest.current = next;
      setFavorites(next);
      setSaveState("pending");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (saveState === "saved") return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [saveState]);

  // Save right away when the page is hidden (switching apps on the phone).
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && timer.current) void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [flush]);

  const add = (pos: Position, id: number) =>
    update((f) => (f[pos].includes(id) ? f : { ...f, [pos]: [...f[pos], id] }));
  const remove = (pos: Position, id: number) => update((f) => ({ ...f, [pos]: f[pos].filter((x) => x !== id) }));
  const reorder = (pos: Position, from: number, to: number) =>
    update((f) => (from === to || from < 0 || to < 0 ? f : { ...f, [pos]: arrayMove(f[pos], from, to) }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-6 items-center justify-end gap-3 text-sm" aria-live="polite">
        {saveState === "saved" && <span className="text-muted">✓ Salvo</span>}
        {(saveState === "pending" || saveState === "saving") && (
          <span className="animate-pulse text-muted">Salvando…</span>
        )}
        {saveState === "error" && (
          <>
            <span className="text-loss">{error ?? "Erro ao salvar."}</span>
            <button type="button" onClick={() => void flush()} className="btn-ghost min-h-9 py-1 text-sm">
              Tentar de novo
            </button>
          </>
        )}
      </div>

      {/* Phone: one lane per row. Tablet/desktop: lanes side by side. */}
      <div className="flex flex-col gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {MY_POSITIONS.map((pos) => (
          <LaneColumn
            key={pos}
            pos={pos}
            ids={favorites[pos]}
            picker={picker}
            byId={byId}
            tiers={tierByRole[pos]}
            onAdd={(id) => add(pos, id)}
            onRemove={(id) => remove(pos, id)}
            onReorder={(from, to) => reorder(pos, from, to)}
          />
        ))}
      </div>
    </div>
  );
}

function LaneColumn({
  pos,
  ids,
  picker,
  byId,
  tiers,
  onAdd,
  onRemove,
  onReorder,
}: {
  pos: Position;
  ids: number[];
  picker: PickerData;
  byId: Map<number, { id: number; key: string; name: string }>;
  tiers: Map<number, number>;
  onAdd: (id: number) => void;
  onRemove: (id: number) => void;
  onReorder: (from: number, to: number) => void;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    // On touch, a short press on the handle starts the drag so the page can still scroll.
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    onReorder(ids.indexOf(Number(e.active.id)), ids.indexOf(Number(e.over.id)));
  }

  return (
    <section className="card flex flex-col gap-3 p-3">
      <header className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-semibold">
          <LaneIcon lane={pos} size={20} />
          {POSITION_LABEL[pos]}
        </h2>
        <span className="text-xs text-muted">{ids.length}</span>
      </header>

      {ids.length === 0 ? (
        <p className="py-2 text-sm text-muted">Nenhum favorito.</p>
      ) : (
        <DndContext id={`favoritos-${pos}`} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ol className="flex flex-col gap-1.5">
              {ids.map((id, idx) => {
                const c = byId.get(id);
                if (!c) return null;
                return (
                  <SortableChampion
                    key={id}
                    id={id}
                    rank={idx + 1}
                    name={c.name}
                    icon={iconUrl(picker.version, c.key)}
                    href={`/build/${c.key}?rota=${pos}`}
                    tier={tiers.get(id)}
                    onRemove={() => onRemove(id)}
                  />
                );
              })}
            </ol>
          </SortableContext>
        </DndContext>
      )}

      <ChampionPicker
        data={picker}
        onSelect={(c) => c && onAdd(c.id)}
        defaultRole={pos}
        title={`Adicionar em ${POSITION_LABEL[pos]}`}
        disabledIds={new Set(ids)}
        triggerClassName="btn-ghost mt-auto flex min-h-10 w-full items-center justify-center gap-1.5 text-sm"
      >
        <span aria-hidden>+</span> Adicionar
      </ChampionPicker>
    </section>
  );
}

function SortableChampion({
  id,
  rank,
  name,
  icon,
  href,
  tier,
  onRemove,
}: {
  id: number;
  rank: number;
  name: string;
  icon: string;
  href: string;
  tier: number | undefined;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 rounded-xl bg-surface-2 py-1 pr-1 pl-1 sm:gap-1.5 ${
        isDragging ? "relative z-10 shadow-xl shadow-black/50 ring-1 ring-gold/60" : ""
      }`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Arrastar ${name} (posição ${rank})`}
        className="grid size-9 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted hover:text-fg active:cursor-grabbing sm:size-7"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
          <circle cx="4" cy="3" r="1.3" />
          <circle cx="10" cy="3" r="1.3" />
          <circle cx="4" cy="7" r="1.3" />
          <circle cx="10" cy="7" r="1.3" />
          <circle cx="4" cy="11" r="1.3" />
          <circle cx="10" cy="11" r="1.3" />
        </svg>
      </button>
      <Link
        href={href}
        title={`Ver a build de ${name}`}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg hover:text-gold-strong sm:gap-1.5"
      >
        <img src={icon} alt="" width={32} height={32} className="rounded-lg" />
        <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
      </Link>
      {tier != null ? (
        <TierBadge tier={tier} />
      ) : (
        <span
          title="Fora da lista de meta do OP.GG nesta rota"
          className="rounded px-1 text-[10px] font-semibold text-muted ring-1 ring-border"
        >
          –
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        className="grid size-9 shrink-0 place-items-center rounded-md text-base text-muted hover:bg-bg/50 hover:text-loss sm:size-7 sm:text-sm"
        aria-label={`Remover ${name}`}
      >
        ✕
      </button>
    </li>
  );
}
