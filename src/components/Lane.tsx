import type { Position } from "@/lib/opgg/api";

const LABEL: Record<Position, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  adc: "ADC",
  support: "Suporte",
};

const ICON_NAME: Record<Position, string> = {
  top: "top",
  jungle: "jungle",
  mid: "middle",
  adc: "bottom",
  support: "utility",
};

/** Accepts our ids (adc), OP.GG (ADC, SUPPORT) and Riot (BOTTOM, UTILITY, MIDDLE) forms. */
export function toLane(value: string | null | undefined): Position | null {
  switch ((value ?? "").toLowerCase()) {
    case "top":
      return "top";
    case "jungle":
      return "jungle";
    case "mid":
    case "middle":
      return "mid";
    case "adc":
    case "bottom":
    case "bot":
      return "adc";
    case "support":
    case "utility":
      return "support";
    default:
      return null;
  }
}

export function laneLabel(value: string | null | undefined) {
  const lane = toLane(value);
  return lane ? LABEL[lane] : null;
}

export function laneIconUrl(lane: Position) {
  return `https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-clash/global/default/assets/images/position-selector/positions/icon-position-${ICON_NAME[lane]}.png`;
}

export function LaneIcon({
  lane: value,
  size = 16,
  className = "",
}: {
  lane: string | null | undefined;
  size?: number;
  className?: string;
}) {
  const lane = toLane(value);
  if (!lane) return null;
  return (
    <img
      src={laneIconUrl(lane)}
      alt=""
      aria-hidden
      width={size}
      height={size}
      loading="lazy"
      className={`inline-block shrink-0 ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

/** Lane icon + name, used wherever a lane is mentioned. */
export function Lane({
  lane: value,
  size = 16,
  className = "",
  label,
}: {
  lane: string | null | undefined;
  size?: number;
  className?: string;
  /** Override the text (e.g. "Suporte" → custom wording). */
  label?: string;
}) {
  const lane = toLane(value);
  if (!lane) return null;
  return (
    <span className={`inline-flex items-center gap-1 align-middle ${className}`}>
      <LaneIcon lane={lane} size={size} />
      {label ?? LABEL[lane]}
    </span>
  );
}
