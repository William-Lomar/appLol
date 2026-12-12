import Link from "next/link";
import { SyncToasts } from "@/components/SyncToasts";
import { ServerToast } from "@/components/Toasts";
import { Lane } from "@/components/Lane";
import { ChampIcon } from "@/components/ChampIcon";
import { MatchBadge } from "@/components/MatchBadge";
import { MatchRow } from "@/components/MatchRow";
import { opggMatchUrl } from "@/lib/config";
import { matchAiHref } from "@/components/MatchHeader";
import { requireUser } from "@/lib/session";
import { getDDragonVersion } from "@/lib/ddragon";
import { QUEUE_LABEL, dateTimeBR, duration, opScore, opScoreClass, pct, wrClass } from "@/lib/format";
import { listStoredMatches, syncMatches, type StoredMatch } from "@/lib/matches";
import { getChampions } from "@/lib/opgg/api";
import { RankChip } from "@/components/RankText";
import { averageRank } from "@/lib/rank";

export const metadata = { title: "Partidas · LoL Painel" };

const FILTERS = [
  { value: "todas", label: "Todas" },
  { value: "com", label: "Com análise" },
  { value: "sem", label: "Sem análise" },
] as const;

const QUEUES = [
  { value: "todas", label: "Todas as filas", types: null },
  { value: "solo", label: "Solo/Duo", types: ["SOLORANKED"] },
  { value: "flex", label: "Flex", types: ["FLEXRANKED"] },
  { value: "normal", label: "Normal", types: ["NORMAL"] },
] as const;

function hrefFor(params: { filtro: string; fila: string }) {
  const sp = new URLSearchParams();
  if (params.fila !== "todas") sp.set("fila", params.fila);
  if (params.filtro !== "todas") sp.set("filtro", params.filtro);
  const q = sp.toString();
  return q ? `/partidas?${q}` : "/partidas";
}

export default async function MatchesPage({ searchParams }: PageProps<"/partidas">) {
  const user = await requireUser();
  const { filtro, fila } = await searchParams;
  const filter = FILTERS.some((f) => f.value === filtro) ? (filtro as string) : "todas";
  const queue = QUEUES.find((q) => q.value === fila) ?? QUEUES[0];

  // Store any new games before listing (OP.GG only keeps the recent ones).
  const sync = await syncMatches().catch((e: unknown) => ({
    stored: 0,
    error: e instanceof Error ? e.message : String(e),
  }));

  let all: StoredMatch[];
  try {
    const stored = await listStoredMatches();
    const types: readonly string[] | null = queue.types;
    all = types ? stored.filter((m) => types.includes(m.game_type)) : stored;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return (
      <p className="card p-5 text-sm text-loss">
        <ServerToast id="partidas-db" kind="error" title="Erro ao ler o banco de dados" description={message} />
        Não foi possível ler o banco de dados: {message}
      </p>
    );
  }
  const [champions, version] = await Promise.all([getChampions(), getDDragonVersion()]);
  const byId = new Map(champions.map((c) => [c.id, c]));

  const analysed = all.filter((m) => m.analise?.trim()).length;
  const avg = averageRank(all.map((m) => ({ tier: m.avg_tier, division: m.avg_division })));
  // With every queue mixed, a higher win rate can just mean easier lobbies: split it per queue.
  const byQueue =
    queue.value === "todas"
      ? QUEUES.filter((q) => q.types)
          .map((q) => {
            const types: readonly string[] = q.types!;
            const ms = all.filter((m) => types.includes(m.game_type));
            const w = ms.filter((m) => m.result === "WIN").length;
            return {
              ...q,
              games: ms.length,
              wr: ms.length ? w / ms.length : null,
              avg: averageRank(ms.map((m) => ({ tier: m.avg_tier, division: m.avg_division }))),
            };
          })
          .filter((q) => q.games > 0)
      : [];
  const wins = all.filter((m) => m.result === "WIN").length;
  const list =
    filter === "com"
      ? all.filter((m) => m.analise?.trim())
      : filter === "sem"
        ? all.filter((m) => !m.analise?.trim())
        : all;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Partidas</h1>
          <p className="mt-1 text-sm text-muted">
            Histórico salvo no banco, com as análises para revisar depois.
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 text-sm sm:flex sm:w-auto sm:gap-4">
          <Summary label={queue.value === "todas" ? "Salvas" : queue.label} value={String(all.length)} />
          <Summary
            label="Vitórias"
            value={pct(all.length ? wins / all.length : null, 0)}
            valueClass={wrClass(all.length ? wins / all.length : null)}
          />
          <Summary
            label="Elo médio das partidas"
            value={avg ? <RankChip tier={avg.tier} division={avg.division} /> : "—"}
          />
          <Summary label="Analisadas" value={`${analysed}/${all.length}`} />
        </div>
      </div>

      {byQueue.length > 1 && (
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          {byQueue.map((q) => (
            <Link
              key={q.value}
              href={hrefFor({ fila: q.value, filtro: filter })}
              className="card flex items-center justify-between gap-3 px-3 py-2 transition-colors hover:border-gold/60"
            >
              <span>
                <span className="block font-semibold">{q.label}</span>
                <span className="text-xs text-muted">{q.games} jogos</span>
              </span>
              <span className="text-right">
                <span className={`block font-semibold ${wrClass(q.wr)}`}>{pct(q.wr, 0)} vitórias</span>
                <span className="text-xs text-muted">
                  {q.avg ? (
                    <>
                      elo médio <RankChip tier={q.avg.tier} division={q.avg.division} className="text-fg" />
                    </>
                  ) : (
                    "elo médio —"
                  )}
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}

      <SyncToasts stored={sync.stored} error={sync.error} />
      {sync.error && (
        <p className="text-xs text-warn">Não foi possível buscar partidas novas agora: {sync.error}</p>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <nav aria-label="Filtrar por fila" className="scroll-row -mx-4 w-[calc(100%+2rem)] px-4 sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0">
          {QUEUES.map((q) => (
            <Link
              key={q.value}
              href={hrefFor({ fila: q.value, filtro: filter })}
              data-active={queue.value === q.value}
              aria-current={queue.value === q.value ? "page" : undefined}
              className="chip"
            >
              {q.label}
            </Link>
          ))}
        </nav>
        <span aria-hidden className="hidden h-5 w-px bg-border sm:block" />
        <nav aria-label="Filtrar por análise" className="scroll-row -mx-4 w-[calc(100%+2rem)] px-4 sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0">
          {FILTERS.map((f) => (
            <Link
              key={f.value}
              href={hrefFor({ fila: queue.value, filtro: f.value })}
              data-active={filter === f.value}
              aria-current={filter === f.value ? "page" : undefined}
              className="chip"
            >
              {f.label}
            </Link>
          ))}
        </nav>
      </div>

      {list.length === 0 ? (
        <p className="card p-5 text-sm text-muted">Nenhuma partida aqui ainda.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {list.map((m) => {
            const win = m.result === "WIN";
            const kda = (m.kills + m.assists) / Math.max(1, m.deaths);
            const hasAnalysis = !!m.analise?.trim();
            return (
              <li key={m.id}>
                <MatchRow
                  href={`/partidas/${encodeURIComponent(m.id)}`}
                  aiHref={matchAiHref(m.id)}
                  opggUrl={opggMatchUrl(user, m.id, m.played_at)}
                  matchId={m.id}
                  className={`card flex flex-wrap items-center gap-x-3 gap-y-2 border-l-4 p-3 sm:gap-x-5 ${
                    win ? "border-l-win" : "border-l-loss"
                  }`}
                >
                  <ChampIcon version={version} championKey={byId.get(m.champion_id)?.key} name={m.champion_name} size={44} />
                  <div className="min-w-0 flex-1 sm:w-48 sm:flex-none">
                    <p className={`flex items-center gap-1.5 text-sm font-semibold ${win ? "text-win" : "text-loss"}`}>
                      <span className="truncate">{m.champion_name}</span>
                      <MatchBadge badge={m.badge} />
                    </p>
                    <p className="truncate text-xs text-muted">
                      {win ? "Vitória" : "Derrota"} · {QUEUE_LABEL[m.game_type] ?? m.game_type}
                      {m.position && (
                        <>
                          {" · "}
                          <Lane lane={m.position} size={14} />
                        </>
                      )}
                    </p>
                  </div>
                  <div className="text-right text-sm sm:w-24 sm:text-left">
                    <p className="font-semibold whitespace-nowrap">
                      {m.kills} / <span className="text-loss">{m.deaths}</span> / {m.assists}
                    </p>
                    <p className="text-xs text-muted">{kda.toFixed(2).replace(".", ",")} KDA</p>
                  </div>
                  <div className="min-w-12 text-right sm:w-16 sm:text-center" title="Nota e posição do OP Score entre os 10 jogadores">
                    <p className={`text-sm font-semibold ${opScoreClass(m.op_score)}`}>{opScore(m.op_score)}</p>
                    <p className="text-xs whitespace-nowrap text-muted">
                      {m.op_score_rank ? `${m.op_score_rank}º de 10` : "OP Score"}
                    </p>
                  </div>
                  {/* Phone: start line 2 (date, analysis badge, OP.GG). */}
                  <span aria-hidden className="-my-1 basis-full sm:hidden" />
                  <div className="flex flex-1 flex-wrap gap-x-3 text-xs text-muted sm:block sm:w-28 sm:flex-none">
                    <p>{dateTimeBR(m.played_at)}</p>
                    <p>{duration(m.duration_s)}</p>
                    {m.avg_tier && (
                      <p title="Elo médio dos 10 jogadores (OP.GG)">
                        <RankChip tier={m.avg_tier} division={m.avg_division} className="text-fg" />
                      </p>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap sm:ml-auto ${
                      hasAnalysis ? "bg-hextech/15 text-hextech" : "bg-surface-2 text-muted"
                    }`}
                  >
                    {hasAnalysis ? "✓ Analisada" : "Sem análise"}
                  </span>
                </MatchRow>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Summary({ label, value, valueClass = "" }: { label: string; value: React.ReactNode; valueClass?: string }) {
  return (
    <div className="card px-3 py-2 text-left sm:text-right">
      <p className="text-xs text-muted">{label}</p>
      <p className={`font-semibold ${valueClass}`}>{value}</p>
    </div>
  );
}
