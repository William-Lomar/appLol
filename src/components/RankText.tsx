import { pct, wrClass } from "@/lib/format";
import type { RankInfo } from "@/lib/live";
import { APEX, TIER_PT, rankEmblemUrl, rankLabel } from "@/lib/rank";

/** A player's rank: emblem, tier and division, LP, and the season's record. */
export function RankText({ rank, empty = "Sem elo" }: { rank: RankInfo | null; empty?: string }) {
  if (!rank) return <span className="text-xs text-muted">{empty}</span>;
  const games = rank.wins + rank.losses;
  const wr = games ? rank.wins / games : null;
  return (
    <span className="flex items-center gap-1.5 text-xs">
      <img src={rankEmblemUrl(rank.tier)} alt="" width={18} height={18} className="shrink-0" loading="lazy" />
      <span className="leading-tight">
        <span className="font-medium whitespace-nowrap">
          {TIER_PT[rank.tier] ?? rank.tier}
          {!APEX.has(rank.tier) && ` ${rank.division}`}
        </span>
        <span className="whitespace-nowrap text-muted"> · {rank.lp} PDL</span>
        <span className="block whitespace-nowrap text-muted">
          {rank.wins}V {rank.losses}D <span className={wrClass(wr)}>{pct(wr, 0)}</span>
        </span>
      </span>
    </span>
  );
}

/** Compact rank: emblem and "Bronze II". */
export function RankChip({
  tier,
  division,
  className = "",
}: {
  tier: string | null | undefined;
  division: string | number | null | undefined;
  className?: string;
}) {
  if (!tier) return <span className={`text-muted ${className}`}>—</span>;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap ${className}`}>
      <img src={rankEmblemUrl(tier)} alt="" width={16} height={16} className="shrink-0" loading="lazy" />
      {rankLabel(tier, division)}
    </span>
  );
}
