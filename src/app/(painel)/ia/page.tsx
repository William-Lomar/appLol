import { AiChat } from "@/components/AiChat";
import { MemoryPanel } from "@/components/MemoryPanel";
import { loadChat } from "@/lib/chats";
import { listMemory } from "@/lib/memory";
import { requireUser } from "@/lib/session";

export const metadata = { title: "IA · LoL Painel" };

export default async function AiPage() {
  const [user, messages, memory] = await Promise.all([requireUser(), loadChat("global"), listMemory()]);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">IA</h1>
        <p className="mt-1 text-sm text-muted">
          Conversa geral sobre o desempenho de {user.gameName}#{user.tagLine}: tendências, campeões, rotas e erros que se
          repetem. Para falar de uma partida específica, use a conversa na página dela.
        </p>
      </div>
      <section className="card p-5">
        <AiChat
          header={<h2 className="text-lg font-semibold">Conversa geral</h2>}
          chatId="global"
          initialMessages={messages}
          placeholder="Pergunte sobre suas partidas…"
          suggestions={[
            "Resuma minhas últimas 15 partidas",
            "Quais erros se repetem nas minhas derrotas?",
            "Em qual rota e com quais campeões eu rendo melhor?",
            "Compare meu Solo/Duo com o Flex",
          ]}
        />
      </section>
      <section className="card p-5">
        <h2 className="text-lg font-semibold">O que a IA sabe sobre você</h2>
        <p className="mb-4 mt-1 text-sm text-muted">
          Memória usada em todas as conversas (a geral e as das partidas). A IA atualiza sozinha; você pode apagar ou
          adicionar itens.
        </p>
        <MemoryPanel items={memory} />
      </section>
    </div>
  );
}
