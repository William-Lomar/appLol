import Link from "next/link";
import { Suspense } from "react";
import { BuildGroup, RuneIcon, RunesGroup, SpellIcon, SpellsGroup } from "@/components/Build";
import { ChampIcon } from "@/components/ChampIcon";
import { Lane, LaneIcon } from "@/components/Lane";
import { ServerToast } from "@/components/Toasts";
import { SUMMONER } from "@/lib/config";
import { getDDragonVersion, getRunes, getSpells, type RuneInfo, type SpellInfo } from "@/lib/ddragon";
import { int, pct, wrClass } from "@/lib/format";
import { QUEUE_NAME, getLiveGame, type LivePlayer, type RankInfo } from "@/lib/live";
import { MIN_SAMPLE } from "@/lib/matchup";
import { getChampions, getLaneMatchup, type Champion, type Position } from "@/lib/opgg/api";
import { LiveTimer, PlayerSearch, RefreshButton } from "./LiveControls";

export const metadata = { title: "Ao vivo · LoL Painel" };

function param(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

function parseRiotId(v: string) {
  const i = v.lastIndexOf("#");
  if (i <= 0 || i === v.length - 1) return null;
  return { gameName: v.slice(0, i).trim(), tagLine: v.slice(i + 1).trim() };
}

export default async function LivePage({ searchParams }: PageProps<"/ao-vivo">) {
  const sp = await searchParams;
  const jogador = param(sp.jogador);
  const target = jogador ? parseRiotId(jogador) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <span aria-hidden className="relative flex size-2.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-loss opacity-60" />
              <span className="relative inline-flex size-2.5 rounded-full bg-loss" />
            </span>
            Partida ao vivo
          </h1>
          <p className="mt-1 text-sm text-muted">
            Times, feitiços, runas e elos da partida em andamento — e a build recomendada para a sua rota.
          </p>
        </div>
        <PlayerSearch initial={jogador} isOther={!!jogador} />
      </div>

      {jogador && !target ? (
        <div className="card p-5 text-sm text-loss">Riot ID inválido: use o formato Nome#TAG.</div>
      ) : (
        <Suspense key={jogador} fallback={<LiveSkeleton />}>
          <LiveContent target={target} />
        </Suspense>
      )}
    </div>
  );
}

function LiveSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true">
      <p className="text-sm text-muted">Procurando partida…</p>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="card h-80 animate-pulse" />
        <div className="card h-80 animate-pulse" />
      </div>
    </div>
  );
}

async function LiveContent({ target }: { target: { gameName: string; tagLine: string } | null }) {
  const lookup = await getLiveGame(target ?? undefined);
  const who = target ? lookup.riotId : `${SUMMONER.gameName}#${SUMMONER.tagLine}`;

  if (lookup.status === "error") {
    return (
      <>
        <ServerToast id={`ao-vivo-err-${lookup.error}`} kind="error" title="Falha ao buscar a partida" description={lookup.error} />
        <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-sm text-loss">Não foi possível consultar a Riot: {lookup.error}</p>
          <RefreshButton />
        </div>
      </>
    );
  }
  if (lookup.status === "not-found") {
    return (
      <>
        <ServerToast id={`ao-vivo-404-${who}`} kind="error" title="Jogador não encontrado" description={who} />
        <div className="card p-5 text-sm text-muted">Nenhuma conta com o Riot ID {who}.</div>
      </>
    );
  }
  if (lookup.status === "not-in-game") {
    return (
      <div className="card flex flex-col items-center gap-3 px-5 py-10 text-center">
        <p className="text-lg font-semibold">{who} não está em partida agora</p>
        <p className="max-w-md text-sm text-muted">
          A página verifica de novo a cada 30 segundos enquanto estiver aberta. A partida aparece assim que a tela de
          carregamento começa.
        </p>
        <RefreshButton autoEverySeconds={30} />
      </div>
    );
  }

  const { game } = lookup;
  const [version, champions, runes, spells] = await Promise.all([
    getDDragonVersion(),
    getChampions(),
    getRunes().catch(() => ({}) as Record<number, RuneInfo>),
    getSpells().catch(() => ({}) as Record<number, SpellInfo>),
  ]);
  const byId = new Map(champions.map((c) => [c.id, c]));
  const me = game.me;
  const myChamp = me ? byId.get(me.championId) : undefined;
  const opponent =
    me?.position && game.mapId === 11
      ? game.teams.find((t) => t.teamId !== me.teamId)?.players.find((p) => p.position === me.position)
      : undefined;
  const oppChamp = opponent ? byId.get(opponent.championId) : undefined;
  // Show my team first.
  const teams = [...game.teams].sort((a, b) => (a.teamId === me?.teamId ? -1 : b.teamId === me?.teamId ? 1 : 0));

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold">{(game.queueId && QUEUE_NAME[game.queueId]) || game.gameMode}</span>
          <LiveTimer startTime={game.startTime} length={game.length} />
          {target && <span className="text-muted">de {who}</span>}
        </div>
        <RefreshButton />
      </div>

      {me && myChamp && (
        <section className="card flex flex-col gap-3 border-gold/60 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <ChampIcon version={version} championKey={myChamp.key} name={myChamp.name} size={48} />
            <div className="min-w-0 flex-1">
              <p className="text-xs uppercase tracking-wider text-gold">{target ? "Jogador" : "Você"}</p>
              <p className="flex flex-wrap items-center gap-x-2 text-lg font-semibold">
                {myChamp.name}
                {me.position && <Lane lane={me.position} size={16} className="text-sm font-normal text-muted" />}
                {oppChamp && (
                  <span className="flex items-center gap-1.5 text-sm font-normal text-muted">
                    vs <ChampIcon version={version} championKey={oppChamp.key} name={oppChamp.name} size={24} />
                    <span className="text-fg">{oppChamp.name}</span>
                  </span>
                )}
              </p>
            </div>
            <Link
              href={`/build/${myChamp.key}${me.position ? `?rota=${me.position}` : ""}`}
              className="text-sm text-gold-strong hover:underline"
            >
              Build completa ›
            </Link>
          </div>
          {me.position && oppChamp ? (
            <Suspense fallback={<div className="h-16 animate-pulse rounded-xl bg-surface-2" />}>
              <LaneAdvice
                position={me.position}
                mine={myChamp}
                opponent={oppChamp}
                version={version}
                runes={runes}
                spells={spells}
              />
            </Suspense>
          ) : null}
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {teams.map((t) => (
          <TeamCard
            key={t.teamId}
            teamId={t.teamId}
            players={t.players}
            bans={t.bans}
            mine={t.teamId === me?.teamId}
            byId={byId}
            version={version}
            runes={runes}
            spells={spells}
            target={target != null}
          />
        ))}
      </div>

      {game.mapId === 11 && (
        <p className="text-xs text-muted">
          A Riot não informa as rotas durante a partida: elas são estimadas pelo Golpear e pelas rotas em que cada
          campeão costuma ser jogado no OP.GG.
        </p>
      )}
    </div>
  );
}

async function LaneAdvice({
  position,
  mine,
  opponent,
  version,
  runes,
  spells,
}: {
  position: Position;
  mine: Champion;
  opponent: Champion;
  version: string;
  runes: Record<number, RuneInfo>;
  spells: Record<number, SpellInfo>;
}) {
  let m;
  try {
    m = await getLaneMatchup(position, mine.arg, opponent.arg, opponent.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return (
      <>
        <ServerToast id={`ao-vivo-matchup-${mine.id}-${opponent.id}`} kind="error" title="Falha ao consultar o confronto" description={msg} />
        <p className="text-sm text-loss">Não foi possível carregar o confronto: {msg}</p>
      </>
    );
  }
  const low = m.play < MIN_SAMPLE;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <span>
          <span className="text-muted">Vitória no confronto </span>
          <span className={`font-semibold ${low ? "text-warn" : wrClass(m.winRate)}`}>
            {m.play ? pct(m.winRate) : "sem dados"}
          </span>
          {m.play > 0 && <span className="text-xs text-muted"> · {int(m.play)} partidas</span>}
        </span>
        {m.laneAdvantage &&
          (m.laneAdvantage.toUpperCase() === "EVEN" ? (
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs">Rota equilibrada</span>
          ) : (
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                m.laneAdvantage === mine.name ? "bg-win/15 text-win" : "bg-loss/15 text-loss"
              }`}
            >
              Vantagem na rota: {m.laneAdvantage}
            </span>
          ))}
      </div>
      {m.tip && (
        <p className="rounded-xl border border-hextech/30 bg-hextech/5 px-4 py-3 text-sm">
          <span className="font-semibold text-hextech">Dica contra {opponent.name}: </span>
          {m.tip}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 border-t border-border pt-3">
        <SpellsGroup set={m.spells} spells={spells} />
        {m.runes && <RunesGroup page={m.runes} runes={runes} />}
        <BuildGroup label="Iniciais" set={m.build.starter} version={version} />
        <BuildGroup label="Build principal" set={m.build.core} version={version} arrows />
        <BuildGroup label="Botas" set={m.build.boots} version={version} />
      </div>
    </div>
  );
}

const TIER_PT: Record<string, string> = {
  IRON: "Ferro",
  BRONZE: "Bronze",
  SILVER: "Prata",
  GOLD: "Ouro",
  PLATINUM: "Platina",
  EMERALD: "Esmeralda",
  DIAMOND: "Diamante",
  MASTER: "Mestre",
  GRANDMASTER: "Grão-Mestre",
  CHALLENGER: "Desafiante",
};
const APEX = new Set(["MASTER", "GRANDMASTER", "CHALLENGER"]);

function rankEmblemUrl(tier: string) {
  return `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests/${tier.toLowerCase()}.png`;
}

function RankText({ rank }: { rank: RankInfo | null }) {
  if (!rank) return <span className="text-xs text-muted">Sem elo</span>;
  const games = rank.wins + rank.losses;
  const wr = games ? rank.wins / games : null;
  return (
    <span className="flex items-center gap-1.5 text-xs">
      <img src={rankEmblemUrl(rank.tier)} alt="" width={18} height={18} className="shrink-0" loading="lazy" />
      <span className="leading-tight">
        <span className="font-medium">
          {TIER_PT[rank.tier] ?? rank.tier}
          {!APEX.has(rank.tier) && ` ${rank.division}`}
        </span>
        <span className="text-muted"> · {rank.lp} PDL</span>
        <span className="block text-muted">
          {rank.wins}V {rank.losses}D <span className={wrClass(wr)}>{pct(wr, 0)}</span>
        </span>
      </span>
    </span>
  );
}

function TeamCard({
  teamId,
  players,
  bans,
  mine,
  byId,
  version,
  runes,
  spells,
  target,
}: {
  teamId: number;
  players: LivePlayer[];
  bans: number[];
  mine: boolean;
  byId: Map<number, Champion>;
  version: string;
  runes: Record<number, RuneInfo>;
  spells: Record<number, SpellInfo>;
  target: boolean;
}) {
  const blue = teamId === 100;
  return (
    <section className={`card overflow-hidden border-t-2 ${blue ? "border-t-hextech" : "border-t-loss"}`}>
      <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-2">
        <h2 className={`text-sm font-semibold ${blue ? "text-hextech" : "text-loss"}`}>
          Time {blue ? "azul" : "vermelho"}
          <span className="ml-2 font-normal text-muted">{mine ? (target ? "· aliados" : "· seu time") : "· inimigos"}</span>
        </h2>
        {bans.some((b) => b > 0) && (
          <div className="flex items-center gap-1" title="Banimentos">
            <span className="mr-1 text-[10px] uppercase text-muted">Bans</span>
            {bans
              .filter((b) => b > 0)
              .map((b, i) => {
                const c = byId.get(b);
                return (
                  <ChampIcon
                    key={`${b}-${i}`}
                    version={version}
                    championKey={c?.key}
                    name={c?.name ?? "?"}
                    size={20}
                    className="opacity-60 grayscale"
                  />
                );
              })}
          </div>
        )}
      </header>
      <ul className="flex flex-col">
        {players.map((p, i) => {
          const c = byId.get(p.championId);
          return (
            <li
              key={`${p.puuid ?? p.riotId}-${i}`}
              className={`flex items-center gap-2.5 border-t border-border px-3 py-2 sm:px-4 ${
                p.isMe ? "bg-gold/10" : ""
              }`}
            >
              <span className="w-5 shrink-0">{p.position && <LaneIcon lane={p.position} size={18} />}</span>
              <Link href={c ? `/build/${c.key}${p.position ? `?rota=${p.position}` : ""}` : "#"} title={`Build de ${c?.name}`}>
                <ChampIcon version={version} championKey={c?.key} name={c?.name ?? "?"} size={40} />
              </Link>
              <div className="flex flex-col gap-0.5">
                <SpellIcon id={p.spells[0]} spells={spells} size={18} />
                <SpellIcon id={p.spells[1]} spells={spells} size={18} />
              </div>
              <div className="flex flex-col items-center gap-0.5">
                {p.keystone != null && <RuneIcon id={p.keystone} runes={runes} size={20} className="bg-black/40" />}
                {p.subStyle != null && <RuneIcon id={p.subStyle} runes={runes} size={14} className="opacity-80" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm ${p.isMe ? "font-semibold text-gold-strong" : ""}`}>
                  {p.riotId.split("#")[0]}
                </p>
                <p className="truncate text-xs text-muted">{c?.name ?? p.championId}</p>
              </div>
              <RankText rank={p.rank} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
