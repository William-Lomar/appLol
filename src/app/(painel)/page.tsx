import Link from "next/link";
import { SyncToasts } from "@/components/SyncToasts";
import { ServerToast } from "@/components/Toasts";
import { Lane } from "@/components/Lane";
import { Suspense } from "react";
import { RefreshDashboard } from "./RefreshDashboard";
import { ChampIcon } from "@/components/ChampIcon";
import { MatchBadge } from "@/components/MatchBadge";
import { MatchRow } from "@/components/MatchRow";
import { MY_POSITIONS, opggMatchUrl, opggProfileUrl } from "@/lib/config";
import { matchAiHref } from "@/components/MatchHeader";
import { requireUser } from "@/lib/session";
import { getDDragonVersion, itemIconUrl } from "@/lib/ddragon";
import { getFavorites } from "@/lib/favorites";
import {
  QUEUE_LABEL,
  TIER_LABEL,
  dateTimeBR,
  duration,
  int,
  opScore,
  opScoreClass,
  pct,
  timeAgo,
  wrClass,
} from "@/lib/format";
import { getBadges, syncMatches, type Badge } from "@/lib/matches";
import { RankChip } from "@/components/RankText";
import { averageRank } from "@/lib/rank";
import { getChampions, getProfile, type Champion } from "@/lib/opgg/api";

export const metadata = { title: "Painel · LoL Painel" };

async function championMap() {
  const [champions, version] = await Promise.all([getChampions(), getDDragonVersion()]);
  return { byId: new Map(champions.map((c) => [c.id, c])), version };
}

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="-mb-5 flex justify-end">
        <RefreshDashboard />
      </div>
      <Suspense fallback={<div className="card h-36 animate-pulse" />}>
        <ProfileSection />
      </Suspense>
      <Suspense fallback={<div className="card h-40 animate-pulse" />}>
        <FavoritesSection />
      </Suspense>
      <div className="grid gap-8 lg:grid-cols-[1fr_300px]">
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <MatchesSection />
        </Suspense>
        <Suspense fallback={<div className="card h-96 animate-pulse" />}>
          <MostPlayedSection />
        </Suspense>
      </div>
    </div>
  );
}

function SectionError({ title, error }: { title: string; error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <section className="card p-5">
      <ServerToast id={`load-${title}`} kind="error" title={`Erro ao carregar: ${title}`} description={message} />
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-loss">
        Não foi possível carregar: {message}
      </p>
    </section>
  );
}

async function ProfileSection() {
  const user = await requireUser();
  let profile;
  try {
    profile = await getProfile(user.gameName, user.tagLine, user.region);
  } catch (e) {
    return <SectionError title="Perfil" error={e} />;
  }
  const ranked = profile.league_stats.filter(
    (r) => r.game_type === "SOLORANKED" || r.game_type === "FLEXRANKED",
  );
  const opggUrl = opggProfileUrl(user);

  return (
    <section className="card flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-4">
        <div className="relative">
          <img
            src={profile.profile_image_url}
            alt=""
            width={72}
            height={72}
            className="rounded-2xl border border-gold/50"
          />
          <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-gold/50 bg-bg px-2 text-xs text-gold-strong">
            {profile.level}
          </span>
        </div>
        <div>
          <h1 className="text-2xl font-semibold">
            {profile.game_name}
            <span className="ml-1 text-muted">#{profile.tagline}</span>
          </h1>
          <a href={opggUrl} target="_blank" rel="noreferrer" className="text-sm text-hextech hover:underline">
            Ver no OP.GG ↗
          </a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {ranked.map((r) => {
          const games = (r.win ?? 0) + (r.lose ?? 0);
          const wr = games ? (r.win ?? 0) / games : null;
          const tier = r.tier_info.tier;
          return (
            <div key={r.game_type} className="flex items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2.5 sm:gap-3">
              <img src={r.tier_info.tier_image_url} alt="" width={36} height={36} className="shrink-0" />
              <div className="min-w-0 text-sm">
                <p className="text-xs text-muted">{QUEUE_LABEL[r.game_type] ?? r.game_type}</p>
                {tier ? (
                  <>
                    <p className="font-semibold whitespace-nowrap">
                      {TIER_LABEL[tier] ?? tier} {r.tier_info.division}
                      <span className="hidden font-normal text-muted sm:inline"> · {r.tier_info.lp} PDL</span>
                    </p>
                    <p className="text-xs whitespace-nowrap text-muted sm:hidden">{r.tier_info.lp} PDL</p>
                    <p className="text-xs whitespace-nowrap text-muted">
                      {r.win}V {r.lose}D · <span className={wrClass(wr)}>{pct(wr, 0)}</span>
                    </p>
                  </>
                ) : (
                  <p className="font-semibold text-muted">Sem ranque</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

async function FavoritesSection() {
  let favorites;
  let maps;
  try {
    [favorites, maps] = await Promise.all([getFavorites(), championMap()]);
  } catch (e) {
    return <SectionError title="Seus favoritos" error={e} />;
  }
  const { byId, version } = maps;
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Seus favoritos</h2>
        <Link href="/favoritos" className="-my-2 py-2 pl-3 text-sm text-muted hover:text-gold-strong">
          Editar
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {MY_POSITIONS.map((pos) => {
          const champs = favorites[pos].map((id) => byId.get(id)).filter((c): c is Champion => !!c);
          return (
            <Link
              key={pos}
              href={`/matchup?rota=${pos}`}
              className="card group flex flex-col gap-3 p-3 transition-colors hover:border-gold/60 sm:p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <Lane lane={pos} size={18} className="text-sm font-semibold" />
                <span className="text-xs text-muted group-hover:text-gold-strong">Matchup →</span>
              </div>
              {champs.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {champs.map((c) => (
                    <ChampIcon key={c.id} version={version} championKey={c.key} name={c.name} size={32} />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted">Nenhum favorito ainda.</p>
              )}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

async function MatchesSection() {
  const user = await requireUser();
  let badges = new Map<string, Badge>();
  let syncInfo: { stored: number; error?: string } = { stored: 0 };
  let matches;
  let maps;
  try {
    // Also stores new games in the database (never throws on DB errors).
    const [sync, m] = await Promise.all([syncMatches(), championMap()]);
    matches = sync.matches.slice(0, 10);
    syncInfo = { stored: sync.stored, error: sync.error };
    badges = await getBadges(matches.map((x) => x.id)).catch(() => new Map());
    maps = m;
  } catch (e) {
    return <SectionError title="Últimas partidas" error={e} />;
  }
  const { byId, version } = maps;
  const real = matches.filter((m) => m.game_length_second > 300);
  const wins = real.filter((m) => m.participants[0]?.stats.result === "WIN").length;
  const avg = averageRank(real.map((m) => ({ tier: m.average_tier_info?.tier, division: m.average_tier_info?.division })));

  return (
    <section>
      <SyncToasts {...syncInfo} />
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-lg font-semibold whitespace-nowrap">Últimas partidas</h2>
        <span className="text-sm text-muted">
          {wins}V {real.length - wins}D nas últimas {real.length}
          {avg && (
            <>
              {" · elo médio "}
              <RankChip tier={avg.tier} division={avg.division} className="text-fg" />
            </>
          )}
        </span>
      </div>
      <ul className="flex flex-col gap-2">
        {matches.map((m) => {
          const p = m.participants[0];
          if (!p) return null;
          const remake = m.game_length_second <= 300;
          const win = p.stats.result === "WIN";
          const cs = p.stats.minion_kill + p.stats.neutral_minion_kill;
          const csMin = cs / (m.game_length_second / 60);
          const kda = (p.stats.kill + p.stats.assist) / Math.max(1, p.stats.death);
          const champ = byId.get(p.champion_id);
          const accent = remake ? "border-l-muted" : win ? "border-l-win" : "border-l-loss";
          const rowClass = `card flex flex-wrap items-center gap-x-3 gap-y-2 border-l-4 p-3 sm:gap-x-4 ${accent}`;
          // Phone: 3 lines (summary · stats · items). sm and up: one line.
          const content = (
            <>
              <ChampIcon version={version} championKey={champ?.key} name={p.champion_name} size={44} />
              <div className="min-w-0 flex-1 sm:w-32 sm:flex-none">
                <p
                  className={`flex items-center gap-1.5 text-sm font-semibold ${remake ? "text-muted" : win ? "text-win" : "text-loss"}`}
                >
                  {remake ? "Remake" : win ? "Vitória" : "Derrota"}
                  {!remake && <MatchBadge badge={badges.get(m.id) ?? (p.stats.op_score_rank === 1 ? (win ? "MVP" : "ACE") : null)} />}
                </p>
                <p className="truncate text-xs text-muted" title={dateTimeBR(m.created_at)}>
                  {QUEUE_LABEL[m.game_type] ?? m.game_type} · {timeAgo(m.created_at)}
                </p>
              </div>
              <div className="text-right sm:w-24 sm:text-left">
                <p className="text-sm font-semibold whitespace-nowrap">
                  {p.stats.kill} / <span className="text-loss">{p.stats.death}</span> / {p.stats.assist}
                </p>
                <p className="text-xs text-muted">{kda.toFixed(2).replace(".", ",")} KDA</p>
              </div>
              {remake ? (
                <span aria-hidden className="hidden sm:block sm:w-16" />
              ) : (
                <div
                  className="min-w-12 text-right sm:w-16 sm:text-center"
                  title="Nota e posição do OP Score entre os 10 jogadores"
                >
                  <p className={`text-sm font-semibold ${opScoreClass(p.stats.op_score)}`}>
                    {opScore(p.stats.op_score)}
                  </p>
                  <p className="text-xs whitespace-nowrap text-muted">
                    {p.stats.op_score_rank ? `${p.stats.op_score_rank}º de 10` : "OP Score"}
                  </p>
                </div>
              )}
              <div className="flex basis-full flex-wrap items-center gap-x-3 text-xs text-muted sm:grid sm:flex-1 sm:basis-auto sm:grid-flow-col sm:grid-cols-[8.5rem_4.5rem_auto] sm:grid-rows-2 sm:gap-x-4">
                <span>
                  {cs} CS ({csMin.toFixed(1).replace(".", ",")}/min)
                </span>
                <span>{int(p.stats.total_damage_dealt_to_champions)} dano</span>
                <span>{duration(m.game_length_second)}</span>
                {p.position ? <Lane lane={p.position} size={14} /> : <span />}
                {m.average_tier_info?.tier && (
                  <span className="sm:row-span-2" title="Elo médio dos 10 jogadores (OP.GG)">
                    <span className="hidden sm:block">Elo médio</span>
                    <RankChip tier={m.average_tier_info.tier} division={m.average_tier_info.division} className="text-fg" />
                  </span>
                )}
              </div>
              {/* sm and up: items and the OP.GG button on a second line, under the name. */}
              <span aria-hidden className="hidden basis-full sm:block" />
              <div className="flex flex-1 items-center gap-1 sm:pl-[60px]">
                {p.items
                  .map((id, i) => ({ id, name: p.items_names[i] ?? "" }))
                  .filter((x) => x.id > 0)
                  .map(({ id, name }, i) => (
                    <img
                      key={`${id}-${i}`}
                      src={itemIconUrl(version, id)}
                      alt={name}
                      title={name}
                      width={26}
                      height={26}
                      loading="lazy"
                      className="rounded"
                    />
                  ))}
              </div>
            </>
          );
          return (
            <li key={m.id}>
              <MatchRow
                href={remake ? undefined : `/partidas/${encodeURIComponent(m.id)}`}
                aiHref={remake ? undefined : matchAiHref(m.id)}
                opggUrl={opggMatchUrl(user, m.id, m.created_at)}
                matchId={m.id}
                className={rowClass}
              >
                {content}
              </MatchRow>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function MostPlayedSection() {
  const user = await requireUser();
  let profile;
  let maps;
  try {
    [profile, maps] = await Promise.all([
      getProfile(user.gameName, user.tagLine, user.region),
      championMap(),
    ]);
  } catch (e) {
    return <SectionError title="Mais jogados" error={e} />;
  }
  const { byId, version } = maps;
  const stats = profile.most_champions?.champion_stats ?? [];
  return (
    <section>
      <h2 className="mb-3 text-lg font-semibold">Mais jogados na temporada</h2>
      <ul className="card divide-y divide-border">
        {stats.map((c) => {
          const wr = c.play ? c.win / c.play : null;
          const kda = (c.kill + c.assist) / Math.max(1, c.death);
          return (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
              <ChampIcon version={version} championKey={byId.get(c.id)?.key} name={c.champion_name} size={32} />
              <div className="flex-1">
                <p className="text-sm font-medium">{c.champion_name}</p>
                <p className="text-xs text-muted">{kda.toFixed(2).replace(".", ",")} KDA</p>
              </div>
              <div className="text-right text-sm">
                <p className={wrClass(wr)}>{pct(wr, 0)}</p>
                <p className="text-xs text-muted">{c.play} jogos</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
