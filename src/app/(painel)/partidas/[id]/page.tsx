import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/Markdown";
import { MatchHeader, MatchTopBar, matchAiHref } from "@/components/MatchHeader";
import { MatchPlayers } from "@/components/MatchPlayers";
import { MatchTimeline } from "@/components/MatchTimeline";
import { dateTimeBR } from "@/lib/format";
import { getStoredMatch } from "@/lib/matches";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Partida · LoL Painel" };

export default async function MatchPage({ params }: PageProps<"/partidas/[id]">) {
  const { id } = await params;
  const [match, user] = await Promise.all([getStoredMatch(decodeURIComponent(id)), requireUser()]);
  if (!match) notFound();

  return (
    <div className="flex flex-col gap-6">
      <MatchTopBar match={match} account={user} on="partida" />

      <MatchHeader match={match} />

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
            Ainda sem análise.{" "}
            <Link href={matchAiHref(match.id)} className="text-gold-strong hover:underline">
              Converse com a IA
            </Link>{" "}
            e salve a análise que ela propuser (ou peça ao Claude Code, ID <code className="break-all text-fg">{match.id}</code>).
          </p>
        )}
      </section>
    </div>
  );
}
