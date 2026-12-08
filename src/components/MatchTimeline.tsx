import { getDDragonVersion, getItems, itemIconUrl } from "@/lib/ddragon";
import { int } from "@/lib/format";
import type { StoredMatch } from "@/lib/matches";
import { getChampions } from "@/lib/opgg/api";
import type { TimelineDigest } from "@/lib/riot";
import { DeathList } from "./DeathList";
import { ServerToast } from "./Toasts";
import { getMatchTimeline } from "@/lib/timeline";

function clock(s: number) {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function signed(n: number) {
  const v = int(Math.abs(Math.round(n)));
  return n > 0 ? `+${v}` : n < 0 ? `−${v}` : "0";
}

function diffClass(n: number | null) {
  if (n == null) return "text-muted";
  return n > 0 ? "text-win" : n < 0 ? "text-loss" : "text-fg";
}

const POS: Record<string, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "ADC",
  UTILITY: "Suporte",
};

export async function MatchTimeline({ match }: { match: StoredMatch }) {
  const result = await getMatchTimeline(match);
  if (!result.ok) {
    const msg =
      result.reason === "no-key"
        ? "Configure a variável RIOT_KEY para ver a linha do tempo."
        : result.reason === "not-found"
          ? "Não encontrei esta partida na API da Riot."
          : `Não foi possível carregar a linha do tempo: ${result.message}`;
    return (
      <section className="card p-5">
        {result.reason !== "no-key" && (
          <ServerToast id={`timeline-${match.id}`} kind="error" title="Erro na linha do tempo" description={msg} />
        )}
        <h2 className="text-lg font-semibold">Linha do tempo</h2>
        <p className="mt-2 text-sm text-muted">{msg}</p>
      </section>
    );
  }
  const [version, items, champions] = await Promise.all([
    getDDragonVersion(),
    getItems().catch(() => ({}) as Awaited<ReturnType<typeof getItems>>),
    getChampions().catch(() => []),
  ]);
  const d = result.digest;
  const keyById = new Map(champions.map((c) => [c.id, c.key]));
  const opp = d.laneOpponent;

  return (
    <section className="card flex flex-col gap-6 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Linha do tempo</h2>
        <span className="text-xs text-muted">
          API da Riot · {d.matchId}
          {opp && ` · você vs ${opp.champion}`}
        </span>
      </div>

      <GoldChart d={d} />

      <Snapshots d={d} />
      {opp && (
        <p className="-mt-4 text-xs text-muted">
          CS e nível: você / {opp.champion}. Ouro: diferença para o{" "}
          {opp.champion} e do seu time para o inimigo.
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h3 className="mb-2 text-sm font-semibold">
            Suas mortes{" "}
            <span className="font-normal text-muted">
              ({d.myDeaths.length})
            </span>
          </h3>
          {d.myDeaths.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma morte.</p>
          ) : (
            <>
              <DeathList
                deaths={d.myDeaths.map(
                  ({ t, killerId, assisterIds, x, y, zone, gank, lane }) => ({
                    t,
                    killerId,
                    assisterIds,
                    x: x ?? null,
                    y: y ?? null,
                    zone,
                    gank,
                    lane: lane ?? [],
                  }),
                )}
                players={d.players.map((p) => ({
                  id: p.id,
                  championKey: keyById.get(p.championId) ?? p.champion,
                  championName: p.champion,
                  position: p.position,
                  ally: p.team === d.me.team,
                  isMe: p.id === d.me.id,
                }))}
                itemNames={Object.fromEntries(
                  [...new Set(d.myDeaths.flatMap((x) => (x.lane ?? []).flatMap((s) => s.items)))].map((id) => [
                    id,
                    items[id]?.name ?? String(id),
                  ]),
                )}
                version={version}
                mapUrl={`https://ddragon.leagueoflegends.com/cdn/${version}/img/map/map11.png`}
              />
              <p className="mt-1.5 text-xs text-muted">
                Passe o mouse ou toque numa morte para ver o local no mapa. Embaixo de cada uma: nível e itens da sua rota e da
                rota deles naquele momento (o número é o valor em ouro do inventário, e “no bolso” é o ouro ainda não gasto; em vermelho, quem participou da morte).
              </p>
            </>
          )}
          {d.firstBlood && (
            <p className="mt-2 text-xs text-muted">
              First Blood aos {clock(d.firstBlood.t)} para{" "}
              {d.firstBlood.team === "nós" ? "o seu time" : "o inimigo"}
              {d.firstBlood.byMe
                ? " (seu)"
                : d.firstBlood.onMe
                  ? " (em você)"
                  : ""}
              .
            </p>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <div>
            <h3 className="mb-2 text-sm font-semibold">Itens fechados</h3>
            {d.items.length === 0 ? (
              <p className="text-sm text-muted">Nenhum item completo.</p>
            ) : (
              <ol className="flex flex-wrap gap-3">
                {d.items.map((it, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <img
                      src={itemIconUrl(version, it.itemId)}
                      alt=""
                      width={32}
                      height={32}
                      className="rounded-md ring-1 ring-border"
                    />
                    <div className="leading-tight">
                      <p className="text-xs">
                        {items[it.itemId]?.name ?? it.itemId}
                      </p>
                      <p className="font-mono text-xs text-gold-strong">
                        {clock(it.t)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">Objetivos</h3>
            <ol className="flex flex-wrap gap-1.5">
              {d.objectives
                .filter((o) => o.kind !== "Torre" || o.t < 25 * 60)
                .map((o, i) => (
                  <li
                    key={i}
                    className={`rounded-md px-2 py-1 text-xs ${
                      o.team === "nós"
                        ? "bg-win/15 text-win"
                        : "bg-loss/15 text-loss"
                    }`}
                    title={o.team === "nós" ? "Seu time" : "Inimigo"}
                  >
                    <span className="font-mono">{clock(o.t)}</span> {o.kind}
                    {o.detail && ` ${o.detail}`}
                  </li>
                ))}
            </ol>
            <p className="mt-1.5 text-xs text-muted">
              Azul: seu time. Vermelho: inimigo. Torres depois dos 25 min
              omitidas.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Snapshots({ d }: { d: TimelineDigest }) {
  const at = [10, 15, 20]
    .map((m) => d.minutes.find((x) => x.minute === m))
    .filter((x) => !!x);
  if (!at.length) return null;
  const opp = d.laneOpponent;
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[19rem] text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="py-1.5 pr-3 font-normal">Minuto</th>
            <th
              className="py-1.5 pr-3 font-normal"
              title={opp ? `Você / ${opp.champion}` : undefined}
            >
              CS
            </th>
            <th
              className="py-1.5 pr-3 font-normal"
              title={`Seu ouro menos o do ${POS[d.me.position] ?? "adversário"} inimigo`}
            >
              Ouro rota
            </th>
            <th className="py-1.5 pr-3 font-normal">Nível</th>
            <th className="py-1.5 font-normal">Ouro time</th>
          </tr>
        </thead>
        <tbody>
          {at.map((m) => (
            <tr key={m.minute} className="border-t border-border">
              <td className="py-2 pr-3 font-mono">{m.minute}:00</td>
              <td className="py-2 pr-3">
                {m.myCs}
                {m.oppCs != null && (
                  <span className="text-muted"> / {m.oppCs}</span>
                )}
              </td>
              <td
                className={`py-2 pr-3 ${diffClass(m.oppGold == null ? null : m.myGold - m.oppGold)}`}
              >
                {m.oppGold == null
                  ? int(m.myGold)
                  : signed(m.myGold - m.oppGold)}
              </td>
              <td className="py-2 pr-3">
                {m.myLevel}
                {m.oppLevel != null && (
                  <span className="text-muted"> / {m.oppLevel}</span>
                )}
              </td>
              <td className={`py-2 ${diffClass(m.teamGoldDiff)}`}>
                {signed(m.teamGoldDiff)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Team gold difference (area) and your lane difference (line), with your deaths marked. */
function GoldChart({ d }: { d: TimelineDigest }) {
  // Small viewBox so labels stay readable when the chart shrinks to phone width.
  const W = 420;
  const H = 170;
  const pad = { l: 38, r: 6, t: 8, b: 20 };
  const pts = d.minutes;
  const lane = pts.map((m) =>
    m.oppGold == null ? null : m.myGold - m.oppGold,
  );
  const maxAbs = Math.max(
    1000,
    ...pts.map((m) => Math.abs(m.teamGoldDiff)),
    ...lane.map((v) => Math.abs(v ?? 0)),
  );
  const step = maxAbs > 8000 ? 5000 : maxAbs > 3000 ? 2000 : 1000;
  const lim = Math.ceil(maxAbs / step) * step;
  const lastMin = pts[pts.length - 1]?.minute || 1;
  const x = (min: number) => pad.l + (min / lastMin) * (W - pad.l - pad.r);
  const y = (v: number) =>
    pad.t + ((lim - v) / (2 * lim)) * (H - pad.t - pad.b);
  const teamLine = pts
    .map(
      (m, i) =>
        `${i ? "L" : "M"}${x(m.minute).toFixed(1)},${y(m.teamGoldDiff).toFixed(1)}`,
    )
    .join(" ");
  const area = `${teamLine} L${x(lastMin).toFixed(1)},${y(0)} L${x(0)},${y(0)} Z`;
  const laneLine = pts
    .map((m, i) =>
      lane[i] == null
        ? ""
        : `${i ? "L" : "M"}${x(m.minute).toFixed(1)},${y(lane[i]!).toFixed(1)}`,
    )
    .join(" ");
  const ticks = [];
  for (let v = -lim; v <= lim; v += step) ticks.push(v);
  const minuteTicks = [];
  for (let m = 0; m <= lastMin; m += 5) minuteTicks.push(m);

  return (
    <figure className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto max-h-80 w-full"
        role="img"
        aria-label="Diferença de ouro por minuto"
      >
        <defs>
          <clipPath id="above">
            <rect x="0" y="0" width={W} height={y(0)} />
          </clipPath>
          <clipPath id="below">
            <rect x="0" y={y(0)} width={W} height={H} />
          </clipPath>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
              strokeWidth={v === 0 ? 1.2 : 0.6}
            />
            <text
              x={pad.l - 5}
              y={y(v) + 4}
              textAnchor="end"
              fontSize="11"
              fill="var(--muted)"
            >
              {v === 0 ? "0" : `${v > 0 ? "+" : "−"}${Math.abs(v) / 1000}k`}
            </text>
          </g>
        ))}
        {minuteTicks.map((m) => (
          <text
            key={m}
            x={x(m)}
            y={H - 5}
            textAnchor="middle"
            fontSize="11"
            fill="var(--muted)"
          >
            {m}m
          </text>
        ))}
        <path
          d={area}
          fill="var(--win)"
          fillOpacity="0.18"
          clipPath="url(#above)"
        />
        <path
          d={area}
          fill="var(--loss)"
          fillOpacity="0.18"
          clipPath="url(#below)"
        />
        <path
          d={teamLine}
          fill="none"
          stroke="var(--fg)"
          strokeOpacity="0.55"
          strokeWidth="1.5"
        />
        <path
          d={laneLine}
          fill="none"
          stroke="var(--hextech)"
          strokeWidth="2"
        />
        {d.myDeaths.map((death, i) => (
          <g key={i}>
            <line
              x1={x(death.t / 60)}
              x2={x(death.t / 60)}
              y1={pad.t}
              y2={H - pad.b}
              stroke="var(--loss)"
              strokeOpacity="0.35"
              strokeDasharray="3 3"
            />
            <text
              x={x(death.t / 60)}
              y={H - pad.b - 3}
              textAnchor="middle"
              fontSize="11"
              fill="var(--loss)"
            >
              ✕
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span>
          <span className="mr-1 inline-block h-2 w-3 rounded-sm bg-fg/50 align-middle" />
          Ouro do time (vs inimigo)
        </span>
        <span>
          <span className="mr-1 inline-block h-0.5 w-3 bg-hextech align-middle" />
          Seu ouro vs {d.laneOpponent?.champion ?? "rota"}
        </span>
        <span className="text-loss">✕ suas mortes</span>
      </figcaption>
    </figure>
  );
}
