import Link from "next/link";
import { Nav } from "@/components/Nav";
import { requireSession } from "@/lib/session";
import { logout } from "../login/actions";

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 py-5">
        <Link href="/" className="text-sm font-semibold uppercase tracking-[0.25em] text-gold">
          LoL Painel
        </Link>
        <div className="flex items-center gap-2">
          <Nav />
          <form action={logout}>
            <button className="rounded-lg px-3 py-1.5 text-sm text-muted hover:text-loss">Sair</button>
          </form>
        </div>
      </header>
      <main className="flex-1 pb-16">{children}</main>
      <footer className="border-t border-border py-6 text-xs text-muted">
        Dados do OP.GG. Não afiliado à Riot Games.
      </footer>
    </div>
  );
}
