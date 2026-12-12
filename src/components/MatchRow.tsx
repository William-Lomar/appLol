"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AiIcon } from "./AiIcon";
import { notify } from "./Toasts";

type MenuState = { x: number; y: number } | null;

/**
 * A match row: the whole card opens the match page (when `href` is set), it has an
 * OP.GG button, and right-click opens a menu with the same actions.
 */
export function MatchRow({
  href,
  aiHref,
  opggUrl,
  matchId,
  className,
  children,
}: {
  href?: string;
  /** AI chat about this match (icon button and menu item). */
  aiHref?: string;
  opggUrl: string;
  matchId: string;
  className: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [menu, setMenu] = useState<MenuState>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // iPhone has no right-click: a long press opens the same menu.
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const openedAt = useRef(0);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: MouseEvent) => {
      if (Date.now() - openedAt.current < 400) return; // ignore the finger lift that opened it
      if (!menuRef.current?.contains(e.target as Node)) close();
    };
    const arm = setTimeout(() => setArmed(true), 400);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    menuRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => {
      clearTimeout(arm);
      setArmed(false);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menu]);

  function showMenuAt(x: number, y: number) {
    openedAt.current = Date.now();
    const W = 240;
    const H = href ? (aiHref ? 315 : 270) : 160;
    setMenu({
      x: Math.max(8, Math.min(x, window.innerWidth - W - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - H - 8)),
    });
  }

  function openMenu(e: React.MouseEvent) {
    e.preventDefault();
    showMenuAt(e.clientX, e.clientY);
  }

  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }

  function onTouchStart(e: React.TouchEvent) {
    if ((e.target as HTMLElement).closest("[data-no-longpress]")) return;
    const t = e.touches[0];
    cancelPress();
    press.current = {
      x: t.clientX,
      y: t.clientY,
      timer: setTimeout(() => {
        suppressClick.current = true; // the finger lift must not also open the match
        navigator.vibrate?.(10);
        showMenuAt(t.clientX, t.clientY);
        press.current = null;
      }, 450),
    };
  }

  function onTouchMove(e: React.TouchEvent) {
    const t = e.touches[0];
    if (press.current && Math.hypot(t.clientX - press.current.x, t.clientY - press.current.y) > 10) cancelPress();
  }

  async function copy(text: string, label: string) {
    setMenu(null);
    try {
      await navigator.clipboard.writeText(text);
      notify("success", `${label} copiado`, undefined, `copy-${label}`);
    } catch (e) {
      notify("error", `Não foi possível copiar: ${label}`, e instanceof Error ? e.message : String(e));
    }
  }


  const item =
    "flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-sm outline-none hover:bg-surface-2 focus:bg-surface-2";

  return (
    <div
      onContextMenu={openMenu}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={cancelPress}
      onTouchCancel={cancelPress}
      onClickCapture={(e) => {
        if (suppressClick.current) {
          suppressClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      className={`relative select-none [-webkit-touch-callout:none] ${className} ${
        href ? "transition-colors hover:border-gold/60" : ""
      }`}
    >
      {href && (
        <Link href={href} className="absolute inset-0 z-0 rounded-[inherit]" aria-label="Ver partida e análise" />
      )}
      {/* Content stays unpositioned, so the transparent cover link above it takes the clicks. */}
      {children}
      {aiHref && (
        <Link
          href={aiHref}
          data-no-longpress
          className="relative z-10 inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-gold/40 px-2.5 text-xs text-gold-strong transition-colors hover:border-gold hover:bg-gold/10"
          title="Conversar com a IA sobre esta partida"
          aria-label="Conversar com a IA sobre esta partida"
        >
          <AiIcon size={15} />
          IA
        </Link>
      )}
      <a
        href={opggUrl}
        target="_blank"
        rel="noreferrer"
        data-no-longpress
        className="relative z-10 inline-flex min-h-9 shrink-0 items-center rounded-lg border border-border px-2.5 text-xs text-muted transition-colors hover:border-hextech/60 hover:text-hextech"
        title="Abrir esta partida no OP.GG"
      >
        OP.GG ↗
      </a>

      {menu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Ações da partida"
          className={`fixed z-50 w-60 rounded-xl border border-border bg-surface p-1 shadow-2xl shadow-black/60 ${
            armed ? "" : "pointer-events-none"
          }`}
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
              {aiHref && (
                <button role="menuitem" className={item} onClick={() => router.push(aiHref)}>
                  <AiIcon size={16} className="text-gold-strong" />
                  Conversar com a IA
                </button>
              )}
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
          <button role="menuitem" className={item} onClick={() => copy(opggUrl, "Link do OP.GG")}>
            Copiar link do OP.GG
          </button>
          <button role="menuitem" className={item} onClick={() => copy(matchId, "ID da partida")}>
            Copiar ID da partida
          </button>
        </div>
      )}
    </div>
  );
}
