import Link from "next/link";
import { Lane } from "@/components/Lane";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ChampIcon } from "@/components/ChampIcon";
import { Markdown } from "@/components/Markdown";
import { MatchBadge } from "@/components/MatchBadge";
import { MatchPlayers } from "@/components/MatchPlayers";
import { MatchTimeline } from "@/components/MatchTimeline";
import { RankChip } from "@/components/RankText";
import { opggMatchUrl } from "@/lib/config";
import { requireUser } from "@/lib/session";
import { getDDragonVersion, itemIconUrl } from "@/lib/ddragon";
import { QUEUE_LABEL, dateTimeBR, duration, int, opScore } from "@/lib/format";
import { getStoredMatch } from "@/lib/matches";
import { getChampions } from "@/lib/opgg/api";

export const metadata = { title: "Partida · LoL Painel" };

export default async function MatchPage({ params }: PageProps<"/partidas/[id]">) {
  const { id } = await params;
  const [match, user] = await Promise.all([getStoredMatch(decodeURIComponent(id)), requireUser()]);
  if (!match) notFound();

  const [champions, version] = await Promise.all([getChampions(), getDDragonVersion()]);
  const champ = champions.find((c) => c.id === match.champion_id);
  const win = match.result === "WIN";
  const minutes = match.duration_s / 60;
  const kda = (match.kills + match.assists) / Math.max(1, match.deaths);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Link href="/partidas" className="-my-2 py-2 pr-3 text-sm text-muted hover:text-gold-strong">
          ← Partidas
        </Link>
        <a
          href={opggMatchUrl(user, match.id, match.played_at)}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition-colors hover:border-hextech/60 hover:text-hextech"
        >
          Ver no OP.GG ↗
        </a>
      </div>

      <section className={`card flex flex-col gap-5 border-l-4 p-5 ${win ? "border-l-win" : "border-l-loss"}`}>
        <div className="flex flex-wrap items-center gap-4">
          <ChampIcon version={version} championKey={champ?.key} name={match.champion_name} size={64} />
          <div>
            <p className={`text-sm font-semibold ${win ? "text-win" : "text-loss"}`}>{win ? "Vitória" : "Derrota"}</p>
            <h1 className="text-2xl font-semibold">{match.champion_name}</h1>
            <p className="text-sm text-muted">
              {QUEUE_LABEL[match.game_type] ?? match.game_type}
              {match.position && (
                <>
                  {" · "}
                  <Lane lane={match.position} />
                </>
              )}{" "}
              · {dateTimeBR(match.played_at)} · {duration(match.duration_s)}
            </p>
            {match.avg_tier && (
              <p className="mt-0.5 text-sm text-muted">
                Elo médio: <RankChip tier={match.avg_tier} division={match.avg_division} className="text-fg" />
              </p>
            )}
          </div>
          {match.badge && (
            <div className="ml-auto">
              <MatchBadge badge={match.badge} size="md" />
            </div>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="KDA" value={`${match.kills} / ${match.deaths} / ${match.assists}`} detail={`${kda.toFixed(2).replace(".", ",")} KDA`} />
          <Stat label="CS" value={String(match.cs)} detail={`${(match.cs / minutes).toFixed(1).replace(".", ",")}/min`} />
          <Stat label="Dano em campeões" value={int(match.damage)} detail={`${int(Math.round(match.damage / minutes))}/min`} />
          {match.gold != null && (
            <Stat label="Ouro" value={int(match.gold)} detail={`${int(Math.round(match.gold / minutes))}/min`} />
          )}
          {match.wards_placed != null && <Stat label="Sentinelas" value={String(match.wards_placed)} detail="colocadas" />}
          {(match.op_score != null || match.op_score_rank != null) && (
            <Stat
              label="OP Score"
              value={opScore(match.op_score)}
              detail={match.op_score_rank ? `${match.op_score_rank}º de 10 no jogo` : "no jogo"}
            />
          )}
        </dl>

        {match.items.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {match.items
              .map((itemId, i) => ({ itemId, name: match.items_names[i] ?? "" }))
              .filter((x) => x.itemId > 0)
              .map((x, i) => (
                <img
                  key={`${x.itemId}-${i}`}
                  src={itemIconUrl(version, x.itemId)}
                  alt={x.name}
                  title={x.name}
                  width={36}
                  height={36}
                  className="rounded-md ring-1 ring-border"
                />
              ))}
          </div>
        )}
      </section>

      <Suspense
        fallback={
          <section className="card p-5">
            <h2 className="text-lg font-semibold">Jogadores</h2>
            <p className="mt-2 animate-pulse text-sm text-muted">Carregando jogadores e elos da API da Riot…</p>
          </section>
        }
      >
        <MatchPlayers match={match} />
      </Suspense>

      <Suspense
        fallback={
          <section className="card p-5">
            <h2 className="text-lg font-semibold">Linha do tempo</h2>
            <p className="mt-2 animate-pulse text-sm text-muted">Carregando da API da Riot…</p>
          </section>
        }
      >
        <MatchTimeline match={match} />
      </Suspense>

      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Análise</h2>
          {match.analise_updated_at && (
            <span className="text-xs text-muted">Atualizada em {dateTimeBR(match.analise_updated_at)}</span>
          )}
        </div>
        {match.analise?.trim() ? (
          <Markdown>{match.analise}</Markdown>
        ) : (
          <p className="text-sm text-muted">
            Ainda sem análise. Peça ao Claude para analisar esta partida (ID <code className="break-all text-fg">{match.id}</code>) e
            salvar aqui.
          </p>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold">{value}</dd>
      <dd className="text-xs text-muted">{detail}</dd>
    </div>
  );
}
