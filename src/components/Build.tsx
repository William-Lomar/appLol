import type { RuneInfo, SpellInfo } from "@/lib/ddragon";
import { itemIconUrl } from "@/lib/ddragon";
import { int, pct, wrClass } from "@/lib/format";
import type { BuildSet, RunePage, SpellSet } from "@/lib/opgg/api";

/** Shared pieces for showing a recommended build: runes, spells, items and skill order. */

function WinRateLabel({ label, play, win, context }: { label: string; play: number; win: number; context: string }) {
  const wr = play ? win / play : null;
  return (
    <p className="mb-1.5 text-xs text-muted">
      {label}{" "}
      <span className={wrClass(wr)} title={`${int(play)} partidas ${context}`}>
        {pct(wr, 0)}
      </span>
    </p>
  );
}

export function RuneIcon({
  id,
  runes,
  size,
  className = "",
}: {
  id: number;
  runes: Record<number, RuneInfo>;
  size: number;
  className?: string;
}) {
  const info = runes[id];
  if (!info) return null;
  return (
    <img
      src={info.icon}
      alt={info.name}
      title={info.name}
      width={size}
      height={size}
      loading="lazy"
      className={`rounded-full ${className}`}
    />
  );
}

export function RunesGroup({
  page,
  runes,
  context = "no confronto",
}: {
  page: RunePage;
  runes: Record<number, RuneInfo>;
  context?: string;
}) {
  const [keystone, ...primary] = page.primaryRuneIds;
  return (
    <div>
      <WinRateLabel label="Runas" play={page.play} win={page.win} context={context} />
      <div className="flex flex-wrap items-center gap-2">
        <RuneIcon id={keystone} runes={runes} size={36} className="bg-black/40 ring-1 ring-gold/50" />
        <div className="flex items-center gap-1">
          <RuneIcon id={page.primaryPageId} runes={runes} size={18} className="opacity-80" />
          {primary.map((id) => (
            <RuneIcon key={id} id={id} runes={runes} size={26} className="bg-black/30" />
          ))}
        </div>
        <span aria-hidden className="h-6 w-px bg-border" />
        <div className="flex items-center gap-1">
          <RuneIcon id={page.secondaryPageId} runes={runes} size={18} className="opacity-80" />
          {page.secondaryRuneIds.map((id) => (
            <RuneIcon key={id} id={id} runes={runes} size={26} className="bg-black/30" />
          ))}
        </div>
        <span aria-hidden className="h-6 w-px bg-border" />
        <div className="flex items-center gap-0.5">
          {page.statModIds.map((id, i) => (
            <RuneIcon key={`${id}-${i}`} id={id} runes={runes} size={18} className="bg-black/40 p-0.5" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function SpellIcon({
  id,
  spells,
  size = 32,
  className = "",
}: {
  id: number;
  spells: Record<number, SpellInfo>;
  size?: number;
  className?: string;
}) {
  const info = spells[id];
  if (!info) {
    return <span className={`inline-block rounded-md bg-surface-2 ${className}`} style={{ width: size, height: size }} />;
  }
  return (
    <img
      src={info.icon}
      alt={info.name}
      title={info.name}
      width={size}
      height={size}
      loading="lazy"
      className={`rounded-md ring-1 ring-border ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function SpellsGroup({
  set,
  spells,
  context = "no confronto",
}: {
  set: SpellSet | null;
  spells: Record<number, SpellInfo>;
  context?: string;
}) {
  if (!set) return null;
  return (
    <div>
      <WinRateLabel label="Feitiços" play={set.play} win={set.win} context={context} />
      <div className="flex items-center gap-1">
        {set.ids.map((id) => (
          <SpellIcon key={id} id={id} spells={spells} />
        ))}
      </div>
    </div>
  );
}

export function BuildGroup({
  label,
  set,
  version,
  arrows = false,
  context = "no confronto",
}: {
  label: string;
  set: BuildSet | null;
  version: string;
  arrows?: boolean;
  context?: string;
}) {
  if (!set) return null;
  return (
    <div>
      <WinRateLabel label={label} play={set.play} win={set.win} context={context} />
      <div className="flex items-center gap-1">
        {set.items.map((item, i) => (
          <span key={`${item.id}-${i}`} className="flex items-center gap-1">
            {arrows && i > 0 && (
              <span aria-hidden className="text-xs text-muted">
                ›
              </span>
            )}
            <img
              src={itemIconUrl(version, item.id)}
              alt={item.name}
              title={item.name}
              width={32}
              height={32}
              loading="lazy"
              className="rounded-md ring-1 ring-border"
            />
          </span>
        ))}
      </div>
    </div>
  );
}

/** One option per slot (4th, 5th, 6th item): icon + win rate under it. */
export function ItemOptions({
  label,
  sets,
  version,
}: {
  label: string;
  sets: BuildSet[];
  version: string;
}) {
  if (!sets.length) return null;
  return (
    <div>
      <p className="mb-1.5 text-xs text-muted">{label}</p>
      <div className="flex items-start gap-2">
        {sets.map((s) => {
          const item = s.items[0];
          const wr = s.play ? s.win / s.play : null;
          return (
            <div key={item.id} className="flex flex-col items-center gap-0.5">
              <img
                src={itemIconUrl(version, item.id)}
                alt={item.name}
                title={`${item.name} · ${int(s.play)} partidas`}
                width={32}
                height={32}
                loading="lazy"
                className="rounded-md ring-1 ring-border"
              />
              <span className={`text-[10px] ${wrClass(wr)}`}>{pct(wr, 0)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const SKILL_COLOR: Record<string, string> = {
  Q: "bg-hextech/25 text-hextech",
  W: "bg-win/20 text-win",
  E: "bg-gold/20 text-gold-strong",
  R: "bg-loss/20 text-loss",
};

/** Max order (Q › W › E) plus the level-by-level sequence. */
export function SkillOrder({
  priority,
  order,
  play,
  win,
}: {
  priority: string[];
  order: string[];
  play: number;
  win: number;
}) {
  if (!priority.length && !order.length) return null;
  return (
    <div>
      <WinRateLabel label="Habilidades" play={play} win={win} context="com essa ordem" />
      {priority.length > 0 && (
        <div className="mb-2 flex items-center gap-1 text-sm font-semibold">
          {priority.map((k, i) => (
            <span key={k} className="flex items-center gap-1">
              {i > 0 && <span className="text-xs text-muted">›</span>}
              <span className={`grid size-7 place-items-center rounded-md ${SKILL_COLOR[k] ?? "bg-surface-2"}`}>{k}</span>
            </span>
          ))}
        </div>
      )}
      {order.length > 0 && (
        <ol className="flex flex-wrap gap-0.5">
          {order.map((k, i) => (
            <li
              key={i}
              title={`Nível ${i + 1}: ${k}`}
              className={`grid h-7 w-6 place-items-center rounded text-[11px] font-semibold leading-none ${SKILL_COLOR[k] ?? "bg-surface-2"}`}
            >
              <span>
                {k}
                <span className="block text-[8px] font-normal opacity-70">{i + 1}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
