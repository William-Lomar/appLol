import { getDDragonVersion } from "@/lib/ddragon";
import { int } from "@/lib/format";
import type { StoredMatch } from "@/lib/matches";
import { getChampions } from "@/lib/opgg/api";
import { getMatchPlayers, type MatchPlayer } from "@/lib/players";
import { rankLabel } from "@/lib/rank";
import { requireUser } from "@/lib/session";
import { PlayerIcon } from "./PlayerIcon";
import { RankChip, RankText } from "./RankText";
import { ServerToast } from "./Toasts";

function opggPlayerUrl(p: MatchPlayer, region: string) {
  return `https://op.gg/lol/summoners/${region.toLowerCase()}/${encodeURIComponent(`${p.riotIdGameName}-${p.riotIdTagline}`)}`;
}

export async function MatchPlayers({ match }: { match: StoredMatch }) {
  const [result, { region }] = await Promise.all([getMatchPlayers(match), requireUser()]);
  const opggAvg = match.avg_tier ? rankLabel(match.avg_tier, match.avg_division) : null;

  if (!result.ok) {
    const msg =
      result.reason === "no-key"
        ? "Configure a variável RIOT_KEY para ver os jogadores."
        : result.reason === "not-found"
          ? "Não encontrei esta partida na API da Riot."
          : `Não foi possível carregar os jogadores: ${result.message}`;
    return (
      <section className="card p-5">
        {result.reason !== "no-key" && (
          <ServerToast id={`players-${match.id}`} kind="error" title="Erro ao carregar os jogadores" description={msg} />
        )}
        <h2 className="text-lg font-semibold">Jogadores</h2>
        {opggAvg && (
          <p className="mt-2 text-sm">
            Elo médio da partida: <RankChip tier={match.avg_tier} division={match.avg_division} className="font-semibold" />
          </p>
        )}
        <p className="mt-2 text-sm text-muted">{msg}</p>
      </section>
    );
  }

  const [champions, version] = await Promise.all([getChampions().catch(() => []), getDDragonVersion()]);
  const keyById = new Map(champions.map((c) => [c.id, c.key]));
  const { teams, avgSolo, avgFlex, failed } = result.data;
  const flexGame = match.game_type === "FLEXRANKED";
  const soloGame = match.game_type === "SOLORANKED";

  return (
    <section className="card flex flex-col gap-4 p-5">
      {failed > 0 && (
        <ServerToast
          id={`players-ranks-${match.id}`}
          kind="error"
          title="Elo incompleto"
          description={`Não consegui o elo de ${failed} jogador(es) agora (limite da API da Riot). Recarregue em instantes.`}
        />
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Jogadores</h2>
        <span className="text-xs text-muted">Elos atuais (a Riot não guarda o elo da época)</span>
      </div>

      <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
        {opggAvg && (
          <div className="rounded-xl bg-surface-2 px-3 py-2">
            <dt className="text-xs text-muted">Elo médio da partida (OP.GG)</dt>
            <dd className="font-semibold">
              <RankChip tier={match.avg_tier} division={match.avg_division} />
            </dd>
          </div>
        )}
        <AvgStat label="Média atual no Solo/Duo" avg={avgSolo} strong={soloGame} />
        <AvgStat label="Média atual no Flex" avg={avgFlex} strong={flexGame} />
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        {teams.map((team, ti) => (
          <div key={team.teamId} className="flex flex-col gap-1.5">
            <p className={`text-sm font-semibold ${team.win ? "text-win" : "text-loss"}`}>
              {ti === 0 ? "Seu time" : "Time inimigo"} · {team.win ? "Vitória" : "Derrota"}
            </p>
            <ul className="flex flex-col gap-1.5">
              {team.players.map((p) => (
                <li
                  key={p.puuid}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl px-3 py-2 ${
                    p.isMe ? "bg-gold/10 ring-1 ring-gold/40" : "bg-surface-2"
                  }`}
                >
                  <PlayerIcon
                    championKey={keyById.get(p.championId) ?? p.championName}
                    championName={p.championName}
                    position={p.teamPosition}
                    version={version}
                    size={36}
                  />
                  <div className="min-w-0 flex-1">
                    <a
                      href={opggPlayerUrl(p, region)}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate text-sm font-medium hover:text-hextech"
                      title={`${p.riotIdGameName}#${p.riotIdTagline} no OP.GG`}
                    >
                      {p.riotIdGameName}
                      <span className="text-muted">#{p.riotIdTagline}</span>
                    </a>
                    <p className="text-xs whitespace-nowrap text-muted">
                      <span className="text-fg">
                        {p.kills}/<span className="text-loss">{p.deaths}</span>/{p.assists}
                      </span>{" "}
                      · {p.cs} CS · {int(p.damage)} dano
                    </p>
                  </div>
                  <div className="flex basis-full gap-3 sm:basis-auto">
                    <RankCell label="Solo/Duo" rank={p.solo} strong={soloGame} />
                    <RankCell label="Flex" rank={p.flex} strong={flexGame} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function AvgStat({
  label,
  avg,
  strong,
}: {
  label: string;
  avg: { tier: string; division: number | null; count: number } | null;
  strong: boolean;
}) {
  return (
    <div className={`rounded-xl px-3 py-2 ${strong ? "bg-gold/10 ring-1 ring-gold/40" : "bg-surface-2"}`}>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold">
        {avg ? <RankChip tier={avg.tier} division={avg.division} /> : <span className="text-muted">Ninguém ranqueado</span>}
      </dd>
      {avg && <dd className="text-xs text-muted">{avg.count} de 10 ranqueados</dd>}
    </div>
  );
}

function RankCell({ label, rank, strong }: { label: string; rank: MatchPlayer["solo"]; strong: boolean }) {
  return (
    <div className={`min-w-32 flex-1 sm:w-40 sm:flex-none ${strong ? "" : "opacity-75"}`}>
      <p className={`text-[10px] tracking-wide uppercase ${strong ? "text-gold-strong" : "text-muted"}`}>{label}</p>
      <RankText rank={rank} />
    </div>
  );
}
