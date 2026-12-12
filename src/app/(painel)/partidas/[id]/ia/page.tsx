import { notFound } from "next/navigation";
import { AiChat } from "@/components/AiChat";
import { AiIcon } from "@/components/AiIcon";
import { MatchHeader, MatchTopBar } from "@/components/MatchHeader";
import { loadChat, matchScopeId } from "@/lib/chats";
import { getStoredMatch } from "@/lib/matches";
import { requireUser } from "@/lib/session";

export const metadata = { title: "IA da partida · LoL Painel" };

export default async function MatchAiPage({ params }: PageProps<"/partidas/[id]/ia">) {
  const { id } = await params;
  const [match, user] = await Promise.all([getStoredMatch(decodeURIComponent(id)), requireUser()]);
  if (!match) notFound();
  const scope = matchScopeId(match.id);
  const messages = await loadChat(scope);

  return (
    <div className="flex flex-col gap-6">
      <MatchTopBar match={match} account={user} on="ia" />
      <MatchHeader match={match} />
      <section>
        <AiChat
          header={
            <>
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <AiIcon className="text-gold-strong" />
                Conversa sobre a partida
              </h2>
              <p className="mt-1 text-sm text-muted">
                A IA lê esta partida, os 10 jogadores e a linha do tempo. A conversa fica salva aqui.
              </p>
            </>
          }
          chatId={scope}
          initialMessages={messages}
          placeholder="Pergunte sobre esta partida…"
          suggestions={[
            "Por que perdi (ou ganhei) esta partida?",
            "Como foi minha fase de rota?",
            "Analise minhas mortes",
            "Escreva a análise desta partida para salvar",
          ]}
        />
      </section>
    </div>
  );
}
