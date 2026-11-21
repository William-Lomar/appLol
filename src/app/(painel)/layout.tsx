import Link from "next/link";
import { BottomNav, TopNav } from "@/components/Nav";
import { requireSession } from "@/lib/session";
import { logout } from "../login/actions";

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 pt-[env(safe-area-inset-top)] sm:px-6">
      <header className="flex items-center justify-between gap-3 py-4 sm:py-5">
        <Link href="/" className="text-sm font-semibold uppercase tracking-[0.25em] text-gold">
          LoL Painel
        </Link>
        <div className="flex items-center gap-2">
          <TopNav />
          <form action={logout}>
            <button className="rounded-lg px-3 py-2 text-sm text-muted hover:text-loss">Sair</button>
          </form>
        </div>
      </header>
      {/* Bottom padding leaves room for the phone tab bar and the home indicator. */}
      <main className="flex-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-16">{children}</main>
      <footer className="hidden border-t border-border py-6 text-xs text-muted sm:block">
        Dados do OP.GG. Não afiliado à Riot Games.
      </footer>
      <BottomNav />
    </div>
  );
}
