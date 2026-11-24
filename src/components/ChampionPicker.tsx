"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LaneIcon } from "./Lane";

export type PickerChampion = { id: number; key: string; name: string };
export type PickerRole = "top" | "jungle" | "mid" | "adc" | "support";
export type PickerData = {
  champions: PickerChampion[];
  version: string;
  /** Champion ids per role, most picked first, with OP.GG tier (1 = OP … 5 = weak). */
  roles: Record<PickerRole, { id: number; tier: number }[]>;
};

const ROLE_TABS: { value: PickerRole | "all"; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "top", label: "Top" },
  { value: "jungle", label: "Jungle" },
  { value: "mid", label: "Mid" },
  { value: "adc", label: "ADC" },
  { value: "support", label: "Suporte" },
];

export const TIER_LABEL: Record<number, string> = { 1: "OP", 2: "S", 3: "A", 4: "B", 5: "C" };

/** OP.GG lane tier badge (1 = OP … 5 = C). */
export function TierBadge({ tier, className = "" }: { tier: number; className?: string }) {
  return (
    <span
      title={`Tier ${TIER_LABEL[tier] ?? tier} no meta atual`}
      className={`rounded px-1 text-[10px] font-semibold ${
        tier <= 2
          ? "bg-gold text-[#1a1406]"
          : tier === 3
            ? "bg-hextech/20 text-hextech ring-1 ring-hextech/40"
            : "bg-bg text-muted ring-1 ring-border"
      } ${className}`}
    >
      {TIER_LABEL[tier] ?? tier}
    </span>
  );
}

function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
}

export function iconUrl(version: string, key: string) {
  return `https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${key}.png`;
}

/**
 * Popup to pick one champion, with search and a role filter.
 * Renders its own trigger button; `children` overrides the trigger's content.
 */
export function ChampionPicker({
  data,
  value,
  onSelect,
  defaultRole = "all",
  placeholder = "Escolher campeão",
  title = "Escolher campeão",
  disabledIds,
  allowClear = false,
  triggerClassName,
  children,
}: {
  data: PickerData;
  value?: PickerChampion | null;
  onSelect: (champion: PickerChampion | null) => void;
  defaultRole?: PickerRole | "all";
  placeholder?: string;
  title?: string;
  disabledIds?: Set<number>;
  allowClear?: boolean;
  triggerClassName?: string;
  children?: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<PickerRole | "all">(defaultRole);

  const byId = useMemo(() => new Map(data.champions.map((c) => [c.id, c])), [data.champions]);
  const tierById = useMemo(() => {
    if (role === "all") return null;
    return new Map(data.roles[role].map((r) => [r.id, r.tier]));
  }, [data.roles, role]);

  const list = useMemo(() => {
    const q = normalize(query);
    const base =
      role === "all"
        ? data.champions
        : data.roles[role].map((r) => byId.get(r.id)).filter((c): c is PickerChampion => !!c);
    if (!q) return base;
    // While searching, look through every champion so off-meta picks are still findable.
    const pool = role === "all" ? base : [...base, ...data.champions.filter((c) => !tierById?.has(c.id))];
    return pool.filter((c) => normalize(c.name).includes(q) || normalize(c.key).includes(q));
  }, [query, role, data.champions, data.roles, byId, tierById]);

  function show() {
    setQuery("");
    setRole(defaultRole);
    setOpen(true);
  }

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // On touch screens, focusing the search would pop the keyboard over half the grid.
      if (window.matchMedia("(pointer: fine)").matches) {
        requestAnimationFrame(() => searchRef.current?.focus());
      } else {
        d.focus();
      }
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  function choose(c: PickerChampion | null) {
    onSelect(c);
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={show}
        className={
          triggerClassName ??
          "input flex items-center gap-2.5 text-left hover:border-gold/60 focus-visible:border-gold"
        }
        aria-haspopup="dialog"
      >
        {children ??
          (value ? (
            <>
              <img src={iconUrl(data.version, value.key)} alt="" width={26} height={26} className="rounded-md" />
              <span className="flex-1 truncate">{value.name}</span>
            </>
          ) : (
            <span className="flex-1 truncate text-muted">{placeholder}</span>
          ))}
        <span aria-hidden className="text-muted">
          ▾
        </span>
      </button>

      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setOpen(false); // click on backdrop
        }}
        aria-label={title}
        tabIndex={-1}
        className="m-auto w-[min(720px,calc(100vw-24px))] rounded-2xl border border-border bg-surface p-0 text-fg outline-none backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        {open && (
          <div className="flex max-h-[min(720px,calc(100dvh-48px-env(safe-area-inset-top)-env(safe-area-inset-bottom)))] flex-col">
            <div className="flex shrink-0 items-center gap-3 border-b border-border p-3 sm:p-4">
              <h2 className="hidden shrink-0 font-semibold sm:block">{title}</h2>
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && list[0] && !disabledIds?.has(list[0].id)) {
                    e.preventDefault();
                    choose(list[0]);
                  }
                }}
                placeholder={`${title}: buscar pelo nome…`}
                aria-label="Buscar campeão"
                className="input py-2"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid size-10 shrink-0 place-items-center rounded-lg text-2xl leading-none text-muted hover:text-fg"
                aria-label="Fechar"
              >
                ×
              </button>
            </div>

            <div className="scroll-row shrink-0 border-b border-border px-3 py-2.5 sm:flex-wrap sm:px-4 sm:py-3" role="tablist" aria-label="Filtrar por rota">
              {ROLE_TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={role === t.value}
                  data-active={role === t.value}
                  onClick={() => setRole(t.value)}
                  className="chip gap-1.5"
                >
                  {t.value !== "all" && <LaneIcon lane={t.value} size={16} />}
                  {t.label}
                </button>
              ))}
              {allowClear && value && (
                <button type="button" onClick={() => choose(null)} className="chip ml-auto hover:text-loss">
                  Limpar
                </button>
              )}
            </div>

            <div className="min-h-48 overflow-y-auto overscroll-contain p-3 sm:p-4">
              {list.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted">Nenhum campeão encontrado.</p>
              ) : (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(70px,1fr))] gap-1.5 sm:gap-2">
                  {list.map((c) => {
                    const selected = value?.id === c.id;
                    const disabled = disabledIds?.has(c.id) ?? false;
                    const tier = tierById?.get(c.id);
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => choose(c)}
                          title={disabled ? `${c.name} (já adicionado)` : c.name}
                          className={`group relative flex w-full flex-col items-center gap-1 rounded-xl p-1.5 transition-colors ${
                            selected ? "bg-gold/15 ring-1 ring-gold" : "hover:bg-surface-2"
                          } disabled:cursor-not-allowed disabled:opacity-35`}
                        >
                          <img
                            src={iconUrl(data.version, c.key)}
                            alt=""
                            width={56}
                            height={56}
                            loading="lazy"
                            className="rounded-lg"
                          />
                          <span className="w-full truncate text-center text-xs">{c.name}</span>
                          {tier != null && <TierBadge tier={tier} className="absolute right-1 top-1" />}
                          {disabled && (
                            <span className="absolute left-1 top-1 rounded bg-surface-2 px-1 text-[10px] text-muted">✓</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
