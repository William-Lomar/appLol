"use client";

import { usePathname, useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { ChampionPicker, type PickerChampion, type PickerData } from "@/components/ChampionPicker";
import type { Position } from "@/lib/opgg/api";

const LABEL: Record<Position, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  adc: "ADC",
  support: "Suporte",
};
const MY_POSITIONS: Position[] = ["top", "mid", "adc", "support"];
const ALL_POSITIONS: Position[] = ["top", "jungle", "mid", "adc", "support"];
const DEFAULT_ALLY: Record<Position, Position> = {
  adc: "support",
  support: "adc",
  mid: "jungle",
  top: "jungle",
  jungle: "mid",
};

type State = {
  position: Position;
  opponent: PickerChampion | null;
  ally: PickerChampion | null;
  allyPosition: Position;
};

export function MatchupForm({ picker, initial }: { picker: PickerData; initial: State }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [state, setOptimistic] = useOptimistic(initial);

  function go(next: State) {
    const sp = new URLSearchParams();
    sp.set("rota", next.position);
    if (next.opponent) sp.set("vs", next.opponent.name);
    if (next.ally) sp.set("aliado", next.ally.name);
    sp.set("rotaAliado", next.allyPosition);
    startTransition(() => {
      setOptimistic(next);
      router.push(`${pathname}?${sp.toString()}`, { scroll: false });
    });
  }

  function setPosition(position: Position) {
    if (position === state.position) return;
    const allyPosition =
      state.allyPosition === position || state.allyPosition === DEFAULT_ALLY[state.position]
        ? DEFAULT_ALLY[position]
        : state.allyPosition;
    // A lane opponent from another role makes no sense after switching lanes.
    go({ ...state, position, allyPosition, opponent: null });
  }

  return (
    <div className="card flex flex-col gap-4 p-4 sm:gap-5 sm:p-5" aria-busy={pending}>
      <fieldset>
        <legend className="mb-2 text-sm text-muted">Sua rota</legend>
        <div className="flex flex-wrap gap-2">
          {MY_POSITIONS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPosition(p)}
              data-active={p === state.position}
              aria-pressed={p === state.position}
              className="chip min-h-10 px-4"
            >
              {LABEL[p]}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted">Adversário na rota</span>
          <ChampionPicker
            data={picker}
            value={state.opponent}
            onSelect={(c) => go({ ...state, opponent: c })}
            defaultRole={state.position}
            placeholder="Escolher adversário"
            title="Adversário"
            allowClear
          />
        </div>
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted">Aliado (opcional)</span>
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <ChampionPicker
                data={picker}
                value={state.ally}
                onSelect={(c) => go({ ...state, ally: c })}
                defaultRole={state.allyPosition}
                placeholder="Escolher aliado"
                title="Aliado"
                allowClear
              />
            </div>
            <select
              value={state.allyPosition}
              onChange={(e) => go({ ...state, allyPosition: e.target.value as Position })}
              aria-label="Rota do aliado"
              className="input w-28 sm:w-32"
            >
              {ALL_POSITIONS.filter((p) => p !== state.position).map((p) => (
                <option key={p} value={p}>
                  {LABEL[p]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <p className="text-xs text-muted">
        {pending
          ? "Atualizando…"
          : "Escolha o adversário, o aliado ou os dois. A comparação atualiza na hora."}
      </p>
    </div>
  );
}
