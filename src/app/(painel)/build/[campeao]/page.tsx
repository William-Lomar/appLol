import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BuildGroup, ItemOptions, RunesGroup, SkillOrder, SpellsGroup } from "@/components/Build";
import { ChampIcon } from "@/components/ChampIcon";
import { TierBadge } from "@/components/ChampionPicker";
import { LaneIcon } from "@/components/Lane";
import { ServerToast } from "@/components/Toasts";
import { MY_POSITIONS, POSITION_LABEL, isPosition } from "@/lib/config";
import { getDDragonVersion, getRunes, getSpells, type RuneInfo, type SpellInfo } from "@/lib/ddragon";
import { getFavorites } from "@/lib/favorites";
import { int, pct, wrClass } from "@/lib/format";
import {
  findChampion,
  getChampionBuild,
  getChampions,
  getLaneMeta,
  type Champion,
  type CounterEntry,
  type Position,
} from "@/lib/opgg/api";

function param(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

export async function generateMetadata({ params }: PageProps<"/build/[campeao]">) {
  const { campeao } = await params;
  const c = await findChampion(decodeURIComponent(campeao)).catch(() => undefined);
  return { title: `${c?.name ?? "Build"} · LoL Painel` };
}

/** Lane to open when none is given: where it is a favorite, else its most played lane in the meta. */
async function defaultPosition(championId: number): Promise<Position> {
  const favorites = await getFavorites().catch(() => null);
  const fav = favorites && MY_POSITIONS.find((p) => favorites[p].includes(championId));
  if (fav) return fav;
  const meta = await getLaneMeta().catch(() => null);
  if (meta) {
    let best: { pos: Position; pick: number } | null = null;
    for (const p of MY_POSITIONS) {
      const e = meta[p].find((x) => x.id === championId);
      if (e && (!best || e.pickRate > best.pick)) best = { pos: p, pick: e.pickRate };
    }
    if (best) return best.pos;
  }
  return "mid";
}

export default async function BuildPage({ params, searchParams }: PageProps<"/build/[campeao]">) {
  const [{ campeao }, sp] = await Promise.all([params, searchParams]);
  const champion = await findChampion(decodeURIComponent(campeao));
  if (!champion) notFound();
  const rota = param(sp.rota);
  const position: Position = isPosition(rota) ? rota : await defaultPosition(champion.id);
  const version = await getDDragonVersion();

  return (
    <div className="flex flex-col gap-5">
      <Link href="/favoritos" className="text-sm text-muted hover:text-fg">
        ‹ Favoritos
      </Link>
      <div className="flex items-center gap-4">
        <ChampIcon version={version} championKey={champion.key} name={champion.name} size={64} />
        <div>
          <h1 className="text-2xl font-semibold">{champion.name}</h1>
          <p className="text-sm text-muted">Build mais jogada no ranqueado (OP.GG)</p>
        </div>
      </div>

      <nav aria-label="Rota" className="flex flex-wrap gap-1.5">
        {MY_POSITIONS.map((p) => (
          <Link
            key={p}
            href={`/build/${champion.key}?rota=${p}`}
            aria-current={p === position ? "page" : undefined}
            className={`flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm ${
              p === position ? "bg-surface-2 text-gold-strong ring-1 ring-gold/50" : "text-muted hover:text-fg"
            }`}
          >
            <LaneIcon lane={p} size={16} />
            {POSITION_LABEL[p]}
          </Link>
        ))}
      </nav>

      <Suspense key={`${champion.id}-${position}`} fallback={<BuildSkeleton />}>
        <BuildDetails champion={champion} position={position} version={version} />
      </Suspense>
    </div>
  );
}

function BuildSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <p className="text-sm text-muted">Consultando o OP.GG…</p>
      <div className="card h-28 animate-pulse" />
      <div className="card h-40 animate-pulse" />
    </div>
  );
}

async function BuildDetails({
  champion,
  position,
  version,
}: {
  champion: Champion;
  position: Position;
  version: string;
}) {
  const toastId = `build-${champion.id}-${position}`;
  let build;
  try {
    build = await getChampionBuild(champion.arg, position);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return (
      <>
        <ServerToast id={toastId} kind="error" title="Falha ao carregar a build" description={msg} />
        <div className="card p-5 text-sm text-loss">Não foi possível carregar a build: {msg}</div>
      </>
    );
  }
  const [runes, spells, champions] = await Promise.all([
    getRunes().catch(() => ({}) as Record<number, RuneInfo>),
    getSpells().catch(() => ({}) as Record<number, SpellInfo>),
    getChampions(),
  ]);
  const byId = new Map(champions.map((c) => [c.id, c]));
  const empty = !build.core && !build.runes && !build.spells;

  if (empty) {
    return (
      <div className="card p-5 text-sm text-muted">
        O OP.GG não tem dados de {champion.name} em {POSITION_LABEL[position]}. Tente outra rota.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-wrap gap-x-8 gap-y-3 p-4">
        <Metric label="Vitória" value={pct(build.winRate)} valueClass={wrClass(build.winRate)} />
        <Metric label="Escolha" value={pct(build.pickRate)} />
        <Metric label="Banimento" value={pct(build.banRate)} />
        {build.play != null && <Metric label="Partidas" value={int(build.play)} />}
        {build.tier != null && (
          <div>
            <p className="text-xs text-muted">Tier</p>
            <p className="mt-1 flex items-center gap-1.5 text-lg font-semibold">
              <TierBadge tier={build.tier} className="text-xs" />
              {build.rank != null && <span className="text-sm font-normal text-muted">#{build.rank}</span>}
            </p>
          </div>
        )}
      </div>

      <section className="card flex flex-wrap items-end gap-x-8 gap-y-4 p-4">
        <SpellsGroup set={build.spells} spells={spells} context="na rota" />
        {build.runes && <RunesGroup page={build.runes} runes={runes} context="na rota" />}
      </section>

      <section className="card flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <BuildGroup label="Iniciais" set={build.starter} version={version} context="na rota" />
          <BuildGroup label="Botas" set={build.boots} version={version} context="na rota" />
          <BuildGroup label="Build principal" set={build.core} version={version} arrows context="na rota" />
        </div>
        {(build.fourth.length > 0 || build.fifth.length > 0 || build.sixth.length > 0) && (
          <div className="flex flex-wrap gap-x-8 gap-y-4 border-t border-border pt-4">
            <ItemOptions label="4º item" sets={build.fourth} version={version} />
            <ItemOptions label="5º item" sets={build.fifth} version={version} />
            <ItemOptions label="6º item" sets={build.sixth} version={version} />
          </div>
        )}
      </section>

      {(build.skillOrder.length > 0 || build.skillPriority.length > 0) && (
        <section className="card p-4">
          <SkillOrder
            priority={build.skillPriority}
            order={build.skillOrder}
            play={build.skillPlay}
            win={build.skillWin}
          />
        </section>
      )}

      {(build.strongAgainst.length > 0 || build.weakAgainst.length > 0) && (
        <section className="grid gap-4 sm:grid-cols-2">
          <CounterList title="Vai bem contra" list={build.strongAgainst} byId={byId} version={version} />
          <CounterList title="Sofre contra" list={build.weakAgainst} byId={byId} version={version} />
        </section>
      )}

      <div className="flex flex-wrap gap-3 text-sm">
        <Link href={`/matchup?rota=${position}`} className="text-gold-strong hover:underline">
          Comparar no Matchup ›
        </Link>
      </div>
    </div>
  );
}

function Metric({ label, value, valueClass = "" }: { label: string; value: string; valueClass?: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={`text-lg font-semibold ${valueClass}`}>{value}</p>
    </div>
  );
}

function CounterList({
  title,
  list,
  byId,
  version,
}: {
  title: string;
  list: CounterEntry[];
  byId: Map<number, Champion>;
  version: string;
}) {
  if (!list.length) return null;
  return (
    <div className="card p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {list.map((c) => {
          const ch = byId.get(c.championId);
          return (
            <li key={c.championId} className="flex items-center gap-2 rounded-xl bg-surface-2 py-1 pl-1 pr-3">
              <ChampIcon version={version} championKey={ch?.key} name={ch?.name ?? "?"} size={30} />
              <div className="leading-tight">
                <p className="text-xs font-medium">{ch?.name ?? c.championId}</p>
                <p className="text-xs">
                  <span className={wrClass(c.winRate)}>{pct(c.winRate, 0)}</span>
                  <span className="text-muted"> · {int(c.play)}</span>
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
