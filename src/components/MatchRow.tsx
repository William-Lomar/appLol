"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type MenuState = { x: number; y: number } | null;

/**
 * A match row: the whole card opens the match page (when `href` is set), it has an
 * OP.GG button, and right-click opens a menu with the same actions.
 */
export function MatchRow({
  href,
  opggUrl,
  matchId,
  className,
  children,
}: {
  href?: string;
  opggUrl: string;
  matchId: string;
  className: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [menu, setMenu] = useState<MenuState>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  function openMenu(e: React.MouseEvent) {
    e.preventDefault();
    const W = 240;
    const H = href ? 220 : 140;
    setMenu({
      x: Math.min(e.clientX, window.innerWidth - W - 8),
      y: Math.min(e.clientY, window.innerHeight - H - 8),
    });
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // clipboard blocked; nothing else to do
    }
    setMenu(null);
  }

  const item =
    "flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm outline-none hover:bg-surface-2 focus:bg-surface-2";

  return (
    <div onContextMenu={openMenu} className={`relative ${className} ${href ? "transition-colors hover:border-gold/60" : ""}`}>
      {href && (
        <Link href={href} className="absolute inset-0 z-0 rounded-[inherit]" aria-label="Ver partida e análise" />
      )}
      {/* Content stays unpositioned, so the transparent cover link above it takes the clicks. */}
      {children}
      <a
        href={opggUrl}
        target="_blank"
        rel="noreferrer"
        className="relative z-10 shrink-0 rounded-lg border border-border px-2 py-1 text-xs text-muted transition-colors hover:border-hextech/60 hover:text-hextech"
        title="Abrir esta partida no OP.GG"
      >
        OP.GG ↗
      </a>
      {copied && (
        <span className="pointer-events-none absolute -top-3 right-3 z-20 rounded-md bg-hextech px-2 py-0.5 text-xs font-medium text-bg">
          {copied} copiado
        </span>
      )}

      {menu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Ações da partida"
          className="fixed z-50 w-60 rounded-xl border border-border bg-surface p-1 shadow-2xl shadow-black/60"
          style={{ left: menu.x, top: menu.y }}
        >
          {href && (
            <>
              <button role="menuitem" className={item} onClick={() => router.push(href)}>
                Abrir partida e análise
              </button>
              <button
                role="menuitem"
                className={item}
                onClick={() => {
                  window.open(href, "_blank", "noopener");
                  setMenu(null);
                }}
              >
                Abrir em nova aba
              </button>
              <div className="my-1 h-px bg-border" />
            </>
          )}
          <button
            role="menuitem"
            className={item}
            onClick={() => {
              window.open(opggUrl, "_blank", "noopener");
              setMenu(null);
            }}
          >
            Abrir no OP.GG <span className="ml-auto text-muted">↗</span>
          </button>
          <button role="menuitem" className={item} onClick={() => copy(opggUrl, "Link")}>
            Copiar link do OP.GG
          </button>
          <button role="menuitem" className={item} onClick={() => copy(matchId, "ID")}>
            Copiar ID da partida
          </button>
        </div>
      )}
    </div>
  );
}
