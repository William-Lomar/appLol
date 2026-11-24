import { laneIconUrl, laneLabel, toLane } from "./Lane";

/** Champion icon with the player's lane in the corner. */
export function PlayerIcon({
  championKey,
  championName,
  position,
  version,
  size,
}: {
  championKey: string;
  championName: string;
  position: string | null | undefined;
  version: string;
  size: number;
}) {
  const lane = toLane(position);
  const label = laneLabel(position);
  const badge = Math.max(16, Math.round(size * 0.56));
  return (
    <span
      className="relative inline-block shrink-0"
      style={{ width: size, height: size }}
      title={label ? `${championName} (${label})` : championName}
    >
      <img
        src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${championKey}.png`}
        alt={championName}
        width={size}
        height={size}
        loading="lazy"
        className="rounded-md"
      />
      {lane && (
        <img
          src={laneIconUrl(lane)}
          alt={label ?? ""}
          width={badge}
          height={badge}
          loading="lazy"
          className="absolute -right-1.5 -bottom-1.5 rounded-full bg-bg p-[2px] ring-1 ring-border"
          style={{ width: badge, height: badge }}
        />
      )}
    </span>
  );
}
