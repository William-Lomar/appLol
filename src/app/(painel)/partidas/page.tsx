import Link from "next/link";
import { ChampIcon } from "@/components/ChampIcon";
import { POSITION_LABEL } from "@/lib/config";
import { getDDragonVersion } from "@/lib/ddragon";
import { QUEUE_LABEL, dateTimeBR, duration, opScore, opScoreClass, pct, wrClass } from "@/lib/format";
import { listStoredMatches, syncMatches, type StoredMatch } from "@/lib/matches";
import { getChampions } from "@/lib/opgg/api";

export const metadata = { title: "Partidas · LoL Painel" };

const FILTERS = [
  { value: "todas", label: "Todas" },
  { value: "com", label: "Com análise" },
  { value: "sem", label: "Sem análise" },
] as const;

export default async function MatchesPage({ searchParams }: PageProps<"/partidas">) {
  const { filtro } = await searchParams;
  const filter = FILTERS.some((f) => f.value === filtro) ? (filtro as string) : "todas";

  // Store any new games before listing (OP.GG only keeps the recent ones).
  const sync = await syncMatches().catch((e: unknown) => ({
    stored: 0,
    error: e instanceof Error ? e.message : String(e),
  }));

  let all: StoredMatch[];
  try {
    all = await listStoredMatches();
  } catch (e) {
    return (
      <p className="card p-5 text-sm text-loss">
        Não foi possível ler o banco de dados: {e instanceof Error ? e.message : String(e)}
      </p>
    );
  }
  const [champions, version] = await Promise.all([getChampions(), getDDragonVersion()]);
  const byId = new Map(champions.map((c) => [c.id, c]));

  const analysed = all.filter((m) => m.analise?.trim()).length;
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
        <div className="flex gap-4 text-sm">
          <Summary label="Salvas" value={String(all.length)} />
          <Summary
            label="Vitórias"
            value={pct(all.length ? wins / all.length : null, 0)}
            valueClass={wrClass(all.length ? wins / all.length : null)}
          />
          <Summary label="Analisadas" value={`${analysed}/${all.length}`} />
        </div>
      </div>

      {sync.error && (
        <p className="text-xs text-warn">Não foi possível buscar partidas novas agora: {sync.error}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={f.value === "todas" ? "/partidas" : `/partidas?filtro=${f.value}`}
            data-active={filter === f.value}
            className="chip"
          >
            {f.label}
          </Link>
        ))}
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
                <Link
                  href={`/partidas/${encodeURIComponent(m.id)}`}
                  className={`card flex flex-wrap items-center gap-x-5 gap-y-2 border-l-4 p-3 transition-colors hover:border-gold/60 ${
                    win ? "border-l-win" : "border-l-loss"
                  }`}
                >
                  <ChampIcon version={version} championKey={byId.get(m.champion_id)?.key} name={m.champion_name} size={44} />
                  <div className="min-w-28">
                    <p className={`text-sm font-semibold ${win ? "text-win" : "text-loss"}`}>
                      {win ? "Vitória" : "Derrota"} · {m.champion_name}
                    </p>
                    <p className="text-xs text-muted">
                      {QUEUE_LABEL[m.game_type] ?? m.game_type}
                      {m.position && ` · ${POSITION_LABEL[m.position.toLowerCase() as keyof typeof POSITION_LABEL] ?? m.position}`}
                    </p>
                  </div>
                  <div className="min-w-24 text-sm">
                    <p className="font-semibold">
                      {m.kills} / <span className="text-loss">{m.deaths}</span> / {m.assists}
                    </p>
                    <p className="text-xs text-muted">{kda.toFixed(2).replace(".", ",")} KDA</p>
                  </div>
                  <div className="min-w-16 text-center" title="Nota e posição do OP Score entre os 10 jogadores">
                    <p className={`text-sm font-semibold ${opScoreClass(m.op_score)}`}>{opScore(m.op_score)}</p>
                    <p className="text-xs text-muted">
                      {m.op_score_rank ? `${m.op_score_rank}º de 10` : "OP Score"}
                    </p>
                  </div>
                  <div className="text-xs text-muted">
                    <p>{dateTimeBR(m.played_at)}</p>
                    <p>{duration(m.duration_s)}</p>
                  </div>
                  <span
                    className={`ml-auto rounded-full px-2.5 py-1 text-xs font-medium ${
                      hasAnalysis ? "bg-hextech/15 text-hextech" : "bg-surface-2 text-muted"
                    }`}
                  >
                    {hasAnalysis ? "✓ Analisada" : "Sem análise"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Summary({ label, value, valueClass = "" }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="card px-3 py-2 text-right">
      <p className="text-xs text-muted">{label}</p>
      <p className={`font-semibold ${valueClass}`}>{value}</p>
    </div>
  );
}
