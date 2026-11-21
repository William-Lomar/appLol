import Link from "next/link";
import { Suspense } from "react";
import { ChampIcon } from "@/components/ChampIcon";
import { MY_POSITIONS, POSITION_LABEL, SUMMONER } from "@/lib/config";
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
import { syncMatches } from "@/lib/matches";
import { getChampions, getProfile, type Champion } from "@/lib/opgg/api";

export const metadata = { title: "Painel · LoL Painel" };

async function championMap() {
  const [champions, version] = await Promise.all([getChampions(), getDDragonVersion()]);
  return { byId: new Map(champions.map((c) => [c.id, c])), version };
}

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-8">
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
  return (
    <section className="card p-5">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-2 text-sm text-loss">
        Não foi possível carregar do OP.GG: {error instanceof Error ? error.message : String(error)}
      </p>
    </section>
  );
}

async function ProfileSection() {
  let profile;
  try {
    profile = await getProfile(SUMMONER.gameName, SUMMONER.tagLine, SUMMONER.region);
  } catch (e) {
    return <SectionError title="Perfil" error={e} />;
  }
  const ranked = profile.league_stats.filter(
    (r) => r.game_type === "SOLORANKED" || r.game_type === "FLEXRANKED",
  );
  const opggUrl = `https://www.op.gg/summoners/${SUMMONER.region.toLowerCase()}/${encodeURIComponent(
    `${SUMMONER.gameName}-${SUMMONER.tagLine}`,
  )}`;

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
            <div key={r.game_type} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
              <img src={r.tier_info.tier_image_url} alt="" width={40} height={40} />
              <div className="text-sm">
                <p className="text-xs text-muted">{QUEUE_LABEL[r.game_type] ?? r.game_type}</p>
                {tier ? (
                  <>
                    <p className="font-semibold">
                      {TIER_LABEL[tier] ?? tier} {r.tier_info.division} · {r.tier_info.lp} PDL
                    </p>
                    <p className="text-xs text-muted">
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
        <Link href="/favoritos" className="text-sm text-muted hover:text-gold-strong">
          Editar
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {MY_POSITIONS.map((pos) => {
          const champs = favorites[pos].map((id) => byId.get(id)).filter((c): c is Champion => !!c);
          return (
            <Link
              key={pos}
              href={`/matchup?rota=${pos}`}
              className="card group flex flex-col gap-3 p-4 transition-colors hover:border-gold/60"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">{POSITION_LABEL[pos]}</span>
                <span className="text-xs text-muted group-hover:text-gold-strong">Matchup →</span>
              </div>
              {champs.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {champs.map((c) => (
                    <ChampIcon key={c.id} version={version} championKey={c.key} name={c.name} size={36} />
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
  let matches;
  let maps;
  try {
    // Also stores new games in the database (never throws on DB errors).
    const [sync, m] = await Promise.all([syncMatches(), championMap()]);
    matches = sync.matches.slice(0, 10);
    maps = m;
  } catch (e) {
    return <SectionError title="Últimas partidas" error={e} />;
  }
  const { byId, version } = maps;
  const real = matches.filter((m) => m.game_length_second > 300);
  const wins = real.filter((m) => m.participants[0]?.stats.result === "WIN").length;

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Últimas partidas</h2>
        <span className="text-sm text-muted">
          {wins}V {real.length - wins}D nas últimas {real.length}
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
          const rowClass = `card flex flex-wrap items-center gap-x-4 gap-y-2 border-l-4 p-3 ${accent}`;
          const content = (
            <>
              <ChampIcon version={version} championKey={champ?.key} name={p.champion_name} size={44} />
              <div className="min-w-24">
                <p className={`text-sm font-semibold ${remake ? "text-muted" : win ? "text-win" : "text-loss"}`}>
                  {remake ? "Remake" : win ? "Vitória" : "Derrota"}
                </p>
                <p className="text-xs text-muted" title={dateTimeBR(m.created_at)}>
                  {QUEUE_LABEL[m.game_type] ?? m.game_type} · {timeAgo(m.created_at)}
                </p>
              </div>
              <div className="min-w-24">
                <p className="text-sm font-semibold">
                  {p.stats.kill} / <span className="text-loss">{p.stats.death}</span> / {p.stats.assist}
                </p>
                <p className="text-xs text-muted">{kda.toFixed(2).replace(".", ",")} KDA</p>
              </div>
              <div className="min-w-20 text-xs text-muted">
                <p>
                  {cs} CS ({csMin.toFixed(1).replace(".", ",")}/min)
                </p>
                <p>{int(p.stats.total_damage_dealt_to_champions)} dano</p>
              </div>
              {!remake && (
                <div className="min-w-16 text-center" title="Nota e posição do OP Score entre os 10 jogadores">
                  <p className={`text-sm font-semibold ${opScoreClass(p.stats.op_score)}`}>
                    {opScore(p.stats.op_score)}
                  </p>
                  <p className="text-xs text-muted">
                    {p.stats.op_score_rank ? `${p.stats.op_score_rank}º de 10` : "OP Score"}
                  </p>
                </div>
              )}
              <div className="text-xs text-muted">
                <p>{duration(m.game_length_second)}</p>
                {p.position && <p>{POSITION_LABEL[p.position.toLowerCase() as keyof typeof POSITION_LABEL] ?? p.position}</p>}
              </div>
              <div className="ml-auto flex gap-1">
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
              {!remake && p.stats.op_score_rank === 1 && (
                <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-semibold text-gold-strong">MVP</span>
              )}
            </>
          );
          return (
            <li key={m.id}>
              {remake ? (
                <div className={rowClass}>{content}</div>
              ) : (
                <Link
                  href={`/partidas/${encodeURIComponent(m.id)}`}
                  className={`${rowClass} transition-colors hover:border-gold/60`}
                  title="Ver partida e análise"
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

async function MostPlayedSection() {
  let profile;
  let maps;
  try {
    [profile, maps] = await Promise.all([
      getProfile(SUMMONER.gameName, SUMMONER.tagLine, SUMMONER.region),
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
