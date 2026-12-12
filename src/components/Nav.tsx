"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Painel", icon: HomeIcon },
  { href: "/ao-vivo", label: "Ao vivo", icon: LiveIcon },
  { href: "/matchup", label: "Matchup", icon: SwordsIcon },
  { href: "/partidas", label: "Partidas", icon: ListIcon },
  { href: "/favoritos", label: "Favoritos", icon: StarIcon },
  { href: "/ia", label: "IA", icon: ChatIcon },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

/** Desktop / tablet: links in the header. */
export function TopNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Principal" className="hidden items-center gap-1 sm:flex">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={isActive(pathname, l.href) ? "page" : undefined}
          className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
            isActive(pathname, l.href) ? "bg-surface-2 text-gold-strong" : "text-muted hover:text-fg"
          }`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

/** Phone: tab bar fixed to the bottom, above the home indicator. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg sm:hidden"
    >
      <ul className="grid grid-cols-6">
        {LINKS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  active ? "text-gold-strong" : "text-muted"
                }`}
              >
                <Icon active={active} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type IconProps = { active: boolean };

function svgProps(active: boolean) {
  return {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: active ? 2.2 : 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
}

function ChatIcon({ active }: IconProps) {
  return (
    <svg {...svgProps(active)}>
      <path d="M4 5h16v11H9l-5 4z" />
      <path d="M8 9.5h8M8 12.5h5" />
    </svg>
  );
}

function HomeIcon({ active }: IconProps) {
  return (
    <svg {...svgProps(active)}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h5v-6h4v6h5V9.5" />
    </svg>
  );
}

function SwordsIcon({ active }: IconProps) {
  return (
    <svg {...svgProps(active)}>
      <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
      <path d="m13 19 6-6M16 16l4 4M19 21l2-2" />
      <path d="M9.5 6.5 14 2h3v3l-4.5 4.5" />
      <path d="m5 14 4 4M7 17l-3 3M3 19l2 2" />
    </svg>
  );
}

function ListIcon({ active }: IconProps) {
  return (
    <svg {...svgProps(active)}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 9h10M7 13h10M7 17h6" />
    </svg>
  );
}

function StarIcon({ active }: IconProps) {
  return (
    <svg {...svgProps(active)} fill={active ? "currentColor" : "none"}>
      <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
    </svg>
  );
}

function LiveIcon({ active }: IconProps) {
  return (
    <svg {...svgProps(active)}>
      <circle cx="12" cy="12" r="2" fill={active ? "currentColor" : "none"} />
      <path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8" />
    </svg>
  );
}
