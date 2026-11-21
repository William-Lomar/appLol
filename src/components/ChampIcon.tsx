export function ChampIcon({
  version,
  championKey,
  name,
  size = 40,
  className = "",
}: {
  version: string;
  championKey: string | undefined;
  name: string;
  size?: number;
  className?: string;
}) {
  if (!championKey) {
    return (
      <div
        className={`grid shrink-0 place-items-center rounded-lg bg-surface-2 text-xs text-muted ${className}`}
        style={{ width: size, height: size }}
        title={name}
      >
        ?
      </div>
    );
  }
  return (
    <img
      src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/champion/${championKey}.png`}
      alt={name}
      title={name}
      width={size}
      height={size}
      loading="lazy"
      className={`shrink-0 rounded-lg ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
