import type { Badge } from "@/lib/matches";

const STYLE: Record<Badge, { cls: string; title: string }> = {
  MVP: { cls: "bg-gold/15 text-gold-strong ring-gold/40", title: "MVP: maior OP Score do time vencedor" },
  ACE: { cls: "bg-[#8b5cf6]/15 text-[#b9a3ff] ring-[#8b5cf6]/40", title: "ACE: maior OP Score do time derrotado" },
};

export function MatchBadge({ badge, size = "sm" }: { badge: Badge | null | undefined; size?: "sm" | "md" }) {
  if (!badge) return null;
  const s = STYLE[badge];
  return (
    <span
      title={s.title}
      className={`inline-flex shrink-0 items-center rounded-full font-semibold tracking-wide ring-1 ${s.cls} ${
        size === "md" ? "px-3 py-1 text-sm" : "px-2 py-0.5 text-[11px]"
      }`}
    >
      {badge}
    </span>
  );
}
