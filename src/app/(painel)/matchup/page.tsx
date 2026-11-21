import Link from "next/link";
import { Suspense } from "react";
import { ChampIcon } from "@/components/ChampIcon";
import { ALL_POSITIONS, MY_POSITIONS, POSITION_LABEL, isPosition } from "@/lib/config";
import { getDDragonVersion } from "@/lib/ddragon";
import { getFavorites } from "@/lib/favorites";
import { int, pct, wrClass } from "@/lib/format";
import { DEFAULT_ALLY_POSITION, MIN_SAMPLE, rankFavorites, type FavoriteResult } from "@/lib/matchup";
import { findChampion, getChampions, type Champion, type Position } from "@/lib/opgg/api";

export const metadata = { title: "Matchup · LoL Painel" };

const PLAY_STYLE: Record<string, string> = {
  aggressive: "agressivo",
  passive: "passivo",
  defensive: "defensivo",
  neutral: "equilibrado",
  even: "equilibrado",
  balanced: "equilibrado",
};
const SYNERGY_TIER = ["OP", "S", "A", "B", "C"];

function param(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

export default async function MatchupPage({ searchParams }: PageProps<"/matchup">) {
  const sp = await searchParams;
  const rotaParam = param(sp.rota);
  const position: Position = isPosition(rotaParam) && rotaParam !== "jungle" ? rotaParam : "adc";
  const allyParam = param(sp.rotaAliado);
  const allyPosition: Position =
    isPosition(allyParam) && allyParam !== position ? allyParam : DEFAULT_ALLY_POSITION[position];
  const vsName = param(sp.vs);
  const allyName = param(sp.aliado);

  const [champions, version, favorites] = await Promise.all([
    getChampions(),
    getDDragonVersion(),
    getFavorites(),
  ]);
  const [opponent, ally] = await Promise.all([
    vsName ? findChampion(vsName) : undefined,
    allyName ? findChampion(allyName) : undefined,
  ]);
  const byId = new Map(champions.map((c) => [c.id, c]));
  const favChamps = favorites[position].map((id) => byId.get(id)).filter((c): c is Champion => !!c);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Matchup</h1>
        <p className="mt-1 text-sm text-muted">
          Qual dos seus favoritos tem mais chance contra o adversário da rota — e, se ainda não souber quem é,
          qual combina melhor com o seu aliado.
        </p>
      </div>

      <form method="GET" className="card flex flex-col gap-5 p-5">
        <datalist id="champions">
          {champions.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>

        <fieldset>
          <legend className="mb-2 text-sm text-muted">Sua rota</legend>
          <div className="flex flex-wrap gap-2">
            {MY_POSITIONS.map((p) => (
              <label key={p} className="cursor-pointer">
                <input type="radio" name="rota" value={p} defaultChecked={p === position} className="peer sr-only" />
                <span className="chip inline-block peer-checked:border-gold peer-checked:bg-gold/10 peer-checked:text-gold-strong peer-focus-visible:ring-2 peer-focus-visible:ring-gold">
                  {POSITION_LABEL[p]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted">Adversário na rota</span>
            <input name="vs" list="champions" defaultValue={opponent?.name ?? vsName} placeholder="ex.: Caitlyn" className="input" />
          </label>
          <div className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted">Aliado (opcional)</span>
            <div className="flex gap-2">
              <input
                name="aliado"
                list="champions"
                defaultValue={ally?.name ?? allyName}
                placeholder="ex.: Leona"
                aria-label="Campeão aliado"
                className="input"
              />
              <select name="rotaAliado" defaultValue={allyPosition} aria-label="Rota do aliado" className="input w-32">
                {ALL_POSITIONS.filter((p) => p !== position).map((p) => (
                  <option key={p} value={p}>
                    {POSITION_LABEL[p]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted">
            Preencha um dos dois — ou os dois para uma estimativa combinada.
          </p>
          <button type="submit" className="btn-primary">
            Comparar
          </button>
        </div>
      </form>

      {(vsName && !opponent) || (allyName && !ally) ? (
        <p className="text-sm text-loss">
          Campeão não encontrado: {[vsName && !opponent && vsName, allyName && !ally && allyName].filter(Boolean).join(", ")}
        </p>
      ) : null}

      {favChamps.length === 0 ? (
        <div className="card p-5 text-sm text-muted">
          Você ainda não tem favoritos em {POSITION_LABEL[position]}.{" "}
          <Link href="/favoritos" className="text-gold-strong hover:underline">
            Adicionar favoritos
          </Link>
        </div>
      ) : !opponent && !ally ? (
        <div className="card flex flex-wrap items-center gap-3 p-5">
          <p className="text-sm text-muted">Comparando:</p>
          {favChamps.map((c) => (
            <ChampIcon key={c.id} version={version} championKey={c.key} name={c.name} size={36} />
          ))}
        </div>
      ) : (
        <Suspense
          key={`${position}|${opponent?.id}|${ally?.id}|${allyPosition}|${favChamps.map((c) => c.id).join(",")}`}
          fallback={<ResultsSkeleton count={favChamps.length} />}
        >
          <Results
            position={position}
            favorites={favChamps}
            opponent={opponent ?? null}
            ally={ally ?? null}
            allyPosition={allyPosition}
            version={version}
          />
        </Suspense>
      )}
    </div>
  );
}

function ResultsSkeleton({ count }: { count: number }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <p className="text-sm text-muted">Consultando o OP.GG…</p>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card h-24 animate-pulse" />
      ))}
    </div>
  );
}

async function Results({
  position,
  favorites,
  opponent,
  ally,
  allyPosition,
  version,
}: {
  position: Position;
  favorites: Champion[];
  opponent: Champion | null;
  ally: Champion | null;
  allyPosition: Position;
  version: string;
}) {
  const { results, allyTop } = await rankFavorites({ position, favorites, opponent, ally, allyPosition });
  const champs = await getChampions();
  const champById = new Map(champs.map((c) => [c.id, c]));
  const favIds = new Set(favorites.map((c) => c.id));
  const best = results[0]?.score != null ? results[0] : null;
  const tip = results.find((r) => r.vs?.tip)?.vs?.tip;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted">Seus {POSITION_LABEL[position]}</span>
        {opponent && (
          <span className="flex items-center gap-2">
            <span className="text-muted">vs</span>
            <ChampIcon version={version} championKey={opponent.key} name={opponent.name} size={28} />
            <span className="font-medium">{opponent.name}</span>
          </span>
        )}
        {ally && (
          <span className="flex items-center gap-2">
            <span className="text-muted">com</span>
            <ChampIcon version={version} championKey={ally.key} name={ally.name} size={28} />
            <span className="font-medium">
              {ally.name} <span className="text-muted">({POSITION_LABEL[allyPosition]})</span>
            </span>
          </span>
        )}
      </div>

      {best && (
        <div className="card flex items-center gap-4 border-gold/60 p-4">
          <ChampIcon version={version} championKey={best.champion.key} name={best.champion.name} size={56} />
          <div>
            <p className="text-xs uppercase tracking-wider text-gold">Melhor escolha</p>
            <p className="text-xl font-semibold">{best.champion.name}</p>
            <p className="text-sm text-muted">
              Estimativa de vitória <span className={`font-semibold ${wrClass(best.score)}`}>{pct(best.score)}</span>
            </p>
          </div>
        </div>
      )}

      {tip && opponent && (
        <p className="rounded-xl border border-hextech/30 bg-hextech/5 px-4 py-3 text-sm">
          <span className="font-semibold text-hextech">Dica contra {opponent.name}: </span>
          {tip}
        </p>
      )}

      <ol className="flex flex-col gap-3">
        {results.map((r, i) => (
          <ResultRow key={r.champion.id} r={r} rank={i + 1} version={version} opponent={opponent} ally={ally} />
        ))}
      </ol>

      {ally && allyTop.length > 0 && (
        <div className="card p-4">
          <h3 className="text-sm font-semibold">
            Parceiros mais jogados com {ally.name} em {POSITION_LABEL[position]}
          </h3>
          <p className="mb-3 text-xs text-muted">Top 10 do OP.GG. Seus favoritos aparecem em destaque.</p>
          <ul className="flex flex-wrap gap-2">
            {allyTop.map((s) => {
              const c = champById.get(s.synergy_champion_id);
              const wr = s.play ? s.win / s.play : s.win_rate;
              const fav = favIds.has(s.synergy_champion_id);
              return (
                <li
                  key={s.synergy_champion_id}
                  className={`flex items-center gap-2 rounded-xl py-1 pl-1 pr-3 ${
                    fav ? "border border-gold/60 bg-gold/10" : "bg-surface-2"
                  }`}
                >
                  <ChampIcon version={version} championKey={c?.key} name={c?.name ?? "?"} size={30} />
                  <div className="leading-tight">
                    <p className="text-xs font-medium">{c?.name ?? s.synergy_champion_id}</p>
                    <p className="text-xs">
                      <span className={s.play < MIN_SAMPLE ? "text-warn" : wrClass(wr)}>{pct(wr, 0)}</span>
                      <span className="text-muted"> · {int(s.play)}</span>
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="text-xs text-muted">
        Taxas com menos de {MIN_SAMPLE} partidas aparecem em amarelo e não entram na estimativa. A sinergia vem do
        top 10 de parceiros do OP.GG; fora dele, aparece como “sem dados”. Estimativa combinada = vitória no confronto
        + vitória com o aliado − 50%.
      </p>
    </section>
  );
}

function ResultRow({
  r,
  rank,
  version,
  opponent,
  ally,
}: {
  r: FavoriteResult;
  rank: number;
  version: string;
  opponent: Champion | null;
  ally: Champion | null;
}) {
  const vsLow = r.vs && r.vs.play < MIN_SAMPLE;
  const synLow = r.synergy && r.synergy.play < MIN_SAMPLE;
  const style = r.vs?.playStyle ? PLAY_STYLE[r.vs.playStyle] ?? r.vs.playStyle : null;

  return (
    <li className="card flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
      <div className="flex min-w-44 items-center gap-3">
        <span className="w-5 text-center text-sm text-muted">{rank}</span>
        <ChampIcon version={version} championKey={r.champion.key} name={r.champion.name} size={48} />
        <div>
          <p className="font-semibold">{r.champion.name}</p>
          {r.vs?.baseWinRate != null && (
            <p className="text-xs text-muted">Geral na rota: {pct(r.vs.baseWinRate)}</p>
          )}
        </div>
      </div>

      {opponent && (
        <Stat
          label={`vs ${opponent.name}`}
          value={r.vs?.play ? pct(r.vs.winRate) : "sem dados"}
          valueClass={vsLow ? "text-warn" : wrClass(r.vs?.winRate)}
          detail={
            r.vsError
              ? "erro ao consultar"
              : r.vs?.play
                ? `${int(r.vs.play)} partidas${vsLow ? " · amostra pequena" : ""}`
                : "confronto raro"
          }
        />
      )}

      {ally && (
        <Stat
          label={`com ${ally.name}`}
          value={r.synergy ? pct(r.synergy.winRate) : "sem dados"}
          valueClass={synLow ? "text-warn" : wrClass(r.synergy?.winRate)}
          detail={
            r.synergy
              ? `${int(r.synergy.play)} partidas${r.synergy.tier != null ? ` · tier ${SYNERGY_TIER[r.synergy.tier] ?? r.synergy.tier}` : ""}${synLow ? " · amostra pequena" : ""}`
              : "fora do top 10"
          }
        />
      )}

      {opponent && r.vs && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {r.vs.laneAdvantage && (
            <span
              className={`rounded-full px-2 py-0.5 ${
                r.vs.laneAdvantage === r.champion.name ? "bg-win/15 text-win" : "bg-loss/15 text-loss"
              }`}
            >
              Vantagem na rota: {r.vs.laneAdvantage}
            </span>
          )}
          {style && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-muted">Jogar {style}</span>}
        </div>
      )}

      <div className="ml-auto text-right">
        <p className="text-xs text-muted">Estimativa</p>
        <p className={`text-2xl font-semibold ${wrClass(r.score)}`}>{pct(r.score)}</p>
      </div>

      {r.vs?.coreItems.length ? (
        <p className="w-full text-xs text-muted">
          Build mais usada no confronto: <span className="text-fg">{r.vs.coreItems.join(" → ")}</span>
        </p>
      ) : null}
    </li>
  );
}

function Stat({
  label,
  value,
  valueClass,
  detail,
}: {
  label: string;
  value: string;
  valueClass: string;
  detail: string;
}) {
  return (
    <div className="min-w-28">
      <p className="text-xs text-muted">{label}</p>
      <p className={`text-lg font-semibold ${valueClass}`}>{value}</p>
      <p className="text-xs text-muted">{detail}</p>
    </div>
  );
}
