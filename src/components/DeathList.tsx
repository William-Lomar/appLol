"use client";

import { useEffect, useRef, useState } from "react";
import { LaneIcon } from "./Lane";
import { PlayerIcon } from "./PlayerIcon";

export type DeathPlayer = { id: number; championKey: string; championName: string; position: string; ally: boolean; isMe: boolean };
export type DeathSnapshot = { id: number; level: number; gold: number; itemGold: number; pocket: number; items: number[]; inLane: boolean };
export type DeathItem = {
  t: number;
  killerId: number | null;
  assisterIds: number[];
  x: number | null;
  y: number | null;
  zone: string;
  gank: boolean;
  /** Levels and items of the lane players (and anyone in the kill) at that moment. */
  lane: DeathSnapshot[];
};

function short(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")} mil` : String(n);
}

function thousands(n: number) {
  const v = Math.abs(n);
  const s = v >= 1000 ? `${(v / 1000).toFixed(1).replace(".", ",")} mil` : String(Math.round(v));
  return n > 0 ? `+${s}` : n < 0 ? `−${s}` : "0";
}

/** Summoner's Rift playable area in game units (origin bottom-left, blue base). */
const MAP_SIZE = 14870;

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function ZoneIcon({ zone, size = 20 }: { zone: string; size?: number }) {
  if (zone.startsWith("rota superior")) return <LaneIcon lane="top" size={size} />;
  if (zone.startsWith("rota do meio")) return <LaneIcon lane="mid" size={size} />;
  if (zone.startsWith("rota inferior")) return <LaneIcon lane="adc" size={size} />;
  if (zone.startsWith("selva")) return <LaneIcon lane="jungle" size={size} />;
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    "aria-hidden": true,
  };
  if (zone === "rio") {
    return (
      <svg {...common} className="text-hextech">
        <path d="M3 8c2 0 2-2 4.5-2S10 8 12 8s2.5-2 4.5-2S19 8 21 8" />
        <path d="M3 13c2 0 2-2 4.5-2S10 13 12 13s2.5-2 4.5-2S19 13 21 13" />
        <path d="M3 18c2 0 2-2 4.5-2S10 18 12 18s2.5-2 4.5-2S19 18 21 18" />
      </svg>
    );
  }
  return (
    <svg {...common} className="text-muted">
      <path d="M3 11 12 4l9 7" />
      <path d="M5 10v10h14V10" />
    </svg>
  );
}

function MiniMap({ death, mapUrl }: { death: DeathItem; mapUrl: string }) {
  const known = death.x != null && death.y != null;
  const left = known ? (death.x! / MAP_SIZE) * 100 : 50;
  const top = known ? (1 - death.y! / MAP_SIZE) * 100 : 50;
  return (
    <div className="w-56">
      <div className="relative aspect-square w-full overflow-hidden rounded-lg ring-1 ring-border">
        <img src={mapUrl} alt="Mapa de Summoner's Rift" className="h-full w-full" />
        {known && (
          <span
            className="absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-loss shadow-[0_0_0_4px_rgb(239_91_98/0.35)]"
            style={{ left: `${left}%`, top: `${top}%` }}
          />
        )}
      </div>
      <p className="mt-2 text-xs">
        <span className="font-mono text-loss">{clock(death.t)}</span> · {death.zone}
        {!known && " (posição indisponível)"}
      </p>
    </div>
  );
}

/**
 * Your deaths. Hovering a card (desktop) or tapping it (phone) shows where on the map it happened.
 */
export function DeathList({
  deaths,
  players,
  version,
  mapUrl,
  itemNames,
}: {
  deaths: DeathItem[];
  players: DeathPlayer[];
  version: string;
  mapUrl: string;
  itemNames: Record<number, string>;
}) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const open = pinned ?? hovered;

  // Tapping outside closes a pinned map.
  useEffect(() => {
    if (pinned == null) return;
    const onDown = (e: PointerEvent) => {
      if (!listRef.current?.contains(e.target as Node)) setPinned(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPinned(null);
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [pinned]);

  const icon = (id: number, size: number) => {
    const p = byId.get(id);
    return p ? (
      <PlayerIcon
        key={id}
        championKey={p.championKey}
        championName={p.championName}
        position={p.position}
        version={version}
        size={size}
      />
    ) : null;
  };

  return (
    <ol ref={listRef} className="flex flex-col gap-1.5">
      {deaths.map((x, i) => (
        <li
          key={i}
          className="relative"
          // Hover preview only for a real mouse; touch uses the tap (pinned) state.
          onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(i)}
          onPointerLeave={(e) => e.pointerType === "mouse" && setHovered((h) => (h === i ? null : h))}
        >
          <button
            type="button"
            onClick={() => setPinned((p) => (p === i ? null : i))}
            aria-expanded={open === i}
            aria-label={`Morte aos ${clock(x.t)}, ${x.zone}. Ver no mapa`}
            className={`flex w-full flex-wrap items-center gap-x-2.5 gap-y-1.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
              open === i ? "bg-surface-2 ring-1 ring-loss/50" : "bg-surface-2 hover:ring-1 hover:ring-border"
            }`}
          >
            <span className="w-10 shrink-0 font-mono text-xs text-loss">{clock(x.t)}</span>
            {x.killerId ? icon(x.killerId, 38) : <span className="text-xs text-muted">Torre/tropa</span>}
            {x.assisterIds.length > 0 && (
              <>
                <span aria-hidden className="text-muted">
                  +
                </span>
                <span className="flex items-center gap-2">{x.assisterIds.map((id) => icon(id, 30))}</span>
              </>
            )}
            <span className="ml-auto flex items-center gap-1.5 text-xs text-muted">
              {x.gank && <span className="rounded bg-loss/15 px-1.5 text-[11px] font-medium text-loss">jungle</span>}
              {!x.assisterIds.length && x.killerId && (
                <span className="rounded bg-warn/15 px-1.5 text-[11px] font-medium text-warn">solo</span>
              )}
              <span title={x.zone} className="grid size-7 place-items-center rounded-md bg-bg/60 ring-1 ring-border">
                <ZoneIcon zone={x.zone} />
              </span>
            </span>
          </button>
          <LaneState death={x} byId={byId} version={version} itemNames={itemNames} />
          {open === i && (
            <div className="absolute top-full right-0 z-30 mt-1.5 rounded-xl border border-border bg-surface p-3 shadow-2xl shadow-black/60">
              <MiniMap death={x} mapUrl={mapUrl} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Who was ahead at the moment of the death: level and items of each side. */
function LaneState({
  death,
  byId,
  version,
  itemNames,
}: {
  death: DeathItem;
  byId: Map<number, DeathPlayer>;
  version: string;
  itemNames: Record<number, string>;
}) {
  if (!death.lane.length) return null;
  const rows = death.lane.filter((s) => byId.has(s.id));
  const allies = rows.filter((s) => byId.get(s.id)!.ally);
  const enemies = rows.filter((s) => !byId.get(s.id)!.ally);
  // Compare like with like: your lane against theirs (people who only joined the kill are listed, not counted).
  const laneOnly = (list: DeathSnapshot[]) => list.filter((s) => s.inLane);
  const sum = (list: DeathSnapshot[], k: "level" | "itemGold") => laneOnly(list).reduce((a, s) => a + s[k], 0);
  const avgLevel = (list: DeathSnapshot[]) => {
    const l = laneOnly(list);
    return l.length ? sum(list, "level") / l.length : 0;
  };
  const levelDiff = avgLevel(allies) - avgLevel(enemies);
  const itemDiff = sum(allies, "itemGold") - sum(enemies, "itemGold");
  const involved = new Set([death.killerId, ...death.assisterIds]);
  const mine = rows.find((s) => byId.get(s.id)!.isMe);

  const side = (list: DeathSnapshot[], label: string) => (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="text-[10px] tracking-wide text-muted uppercase">{label}</p>
      {list.map((s) => {
        const p = byId.get(s.id)!;
        return (
          <div key={s.id} className="flex items-center gap-1.5">
            <span className="relative shrink-0">
              <PlayerIcon
                championKey={p.championKey}
                championName={p.championName}
                position={p.position}
                version={version}
                size={24}
              />
            </span>
            <span
              className={`w-9 shrink-0 text-xs ${p.isMe ? "font-semibold text-gold-strong" : involved.has(s.id) ? "text-loss" : "text-fg"}`}
              title={involved.has(s.id) ? "Participou da sua morte" : undefined}
            >
              Nv {s.level}
            </span>
            {!s.inLane && <span className="sr-only">(veio de fora da rota)</span>}
            <span className="flex min-w-0 flex-wrap items-center gap-0.5">
              {s.items.map((id, k) => (
                <img
                  key={`${id}-${k}`}
                  src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${id}.png`}
                  alt={itemNames[id] ?? ""}
                  title={itemNames[id] ?? String(id)}
                  width={18}
                  height={18}
                  loading="lazy"
                  className="rounded-sm"
                />
              ))}
              <span className="ml-0.5 text-[11px] whitespace-nowrap text-muted" title="Valor em ouro de tudo no inventário">
                {short(s.itemGold)}
              </span>
              {s.pocket >= 300 && (
                <span
                  className={`text-[11px] whitespace-nowrap ${s.pocket >= 1000 ? "text-warn" : "text-muted"}`}
                  title="Ouro no bolso (não gasto), estimado"
                >
                  · {short(s.pocket)} no bolso
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg bg-bg/40 px-3 py-2">
      {side(allies, "Vocês")}
      {side(enemies, "Eles")}
      <p className="col-span-2 flex flex-wrap gap-x-3 text-xs text-muted">
        <span>
          Rota: nível médio{" "}
          <span className={levelDiff >= 0.5 ? "text-win" : levelDiff <= -0.5 ? "text-loss" : "text-fg"}>
            {levelDiff > 0 ? "+" : levelDiff < 0 ? "−" : ""}
            {Math.abs(levelDiff).toFixed(1).replace(".", ",")}
          </span>
        </span>
        <span>
          Itens{" "}
          <span className={itemDiff >= 300 ? "text-win" : itemDiff <= -300 ? "text-loss" : "text-fg"}>
            {thousands(itemDiff)}
          </span>{" "}
          de ouro
        </span>
        {mine && mine.pocket >= 1000 && (
          <span className="rounded bg-warn/15 px-1.5 font-medium text-warn">
            Você morreu com {short(mine.pocket)} sem gastar
          </span>
        )}
      </p>
    </div>
  );
}
