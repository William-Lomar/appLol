"use client";

import { usePathname, useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { ChampionPicker, type PickerChampion, type PickerData } from "@/components/ChampionPicker";
import { LaneIcon } from "@/components/Lane";
import type { Position } from "@/lib/opgg/api";

const LABEL: Record<Position, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  adc: "ADC",
  support: "Suporte",
};
const MY_POSITIONS: Position[] = ["top", "jungle", "mid", "adc", "support"];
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
        {/* Phone: 5 columns with the icon above the name. sm+: inline chips. */}
        <div className="grid grid-cols-5 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
          {MY_POSITIONS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPosition(p)}
              data-active={p === state.position}
              aria-pressed={p === state.position}
              className="chip min-h-14 flex-col justify-center gap-1 px-1 text-xs sm:min-h-10 sm:flex-row sm:gap-1.5 sm:px-4 sm:text-sm"
            >
              <LaneIcon lane={p} size={18} />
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
          <ChampionPicker
            data={picker}
            value={state.ally}
            onSelect={(c) => go({ ...state, ally: c })}
            defaultRole={state.allyPosition}
            placeholder="Escolher aliado"
            title="Aliado"
            allowClear
          />
          <div role="radiogroup" aria-label="Rota do aliado" className="mt-1 grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap">
            {ALL_POSITIONS.filter((p) => p !== state.position).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={p === state.allyPosition}
                data-active={p === state.allyPosition}
                onClick={() => p !== state.allyPosition && go({ ...state, allyPosition: p })}
                className="chip min-h-12 flex-col justify-center gap-0.5 px-1 text-[11px] sm:min-h-9 sm:flex-row sm:gap-1.5 sm:px-3 sm:text-xs"
              >
                <LaneIcon lane={p} size={16} />
                {LABEL[p]}
              </button>
            ))}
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
