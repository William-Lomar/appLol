"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, getToolName, isTextUIPart, isToolUIPart, type UIMessage } from "ai";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { resetChat, saveProposedAnalysis } from "@/app/(painel)/chat-actions";
import { Markdown } from "./Markdown";
import { notify } from "./Toasts";

const TOOL_LABEL: Record<string, [running: string, done: string]> = {
  listar_partidas: ["Buscando suas partidas…", "Partidas consultadas"],
  detalhe_partida: ["Lendo a partida e a linha do tempo…", "Partida analisada"],
  favoritos: ["Lendo seus favoritos…", "Favoritos consultados"],
  matchup: ["Consultando o matchup no OP.GG…", "Matchup consultado"],
  propor_analise: ["Escrevendo a análise…", "Análise proposta"],
  atualizar_memoria: ["Atualizando a memória…", "Memória atualizada"],
};

/** The server answers errors as JSON ({ error }); show that text instead of the raw body. */
function errorText(e: Error) {
  try {
    const parsed = JSON.parse(e.message) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // not JSON
  }
  return e.message || "Falha ao falar com a IA.";
}

export function AiChat({
  chatId,
  initialMessages,
  placeholder,
  suggestions,
  header,
  compact = false,
}: {
  chatId: string;
  initialMessages: UIMessage[];
  placeholder: string;
  suggestions: string[];
  /** Title of the conversation, shown on the left of the "Nova conversa" button. */
  header?: React.ReactNode;
  compact?: boolean;
}) {
  const [input, setInput] = useState("");
  const [resetting, startReset] = useTransition();
  const router = useRouter();
  const endRef = useRef<HTMLDivElement>(null);
  const { messages, sendMessage, status, stop, setMessages, error, clearError } = useChat({
    id: chatId,
    messages: initialMessages,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      // The server keeps the conversation: send only the new message.
      prepareSendMessagesRequest: ({ messages, id }) => ({ body: { id, message: messages[messages.length - 1] } }),
    }),
    onError: (e) => notify("error", "Erro na IA", errorText(e), `chat-${chatId}`),
    onFinish: ({ message }) => {
      if (message.parts.some((p) => isToolUIPart(p) && getToolName(p) === "atualizar_memoria")) router.refresh();
    },
  });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    // Only follow new messages; on load the page stays at the top (match header first).
    if (status === "ready" && messages === initialMessages) return;
    if (messages.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, status, initialMessages]);

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    clearError();
    sendMessage({ text: t });
    setInput("");
  }

  function newConversation() {
    if (!window.confirm("Começar uma nova conversa? O que for útil sobre você fica guardado na memória antes de apagar esta.")) return;
    startReset(async () => {
      const offline = { ok: false as const, error: "Sem conexão.", canForce: false };
      let r = await resetChat(chatId).catch(() => offline);
      if (!r.ok && r.canForce && window.confirm(`${r.error}\n\nApagar a conversa mesmo assim, sem guardar?`)) {
        r = await resetChat(chatId, true).catch(() => offline);
      }
      if (r.ok) {
        setMessages([]);
        notify(
          "success",
          "Nova conversa iniciada",
          r.remembered ? `${r.remembered} ${r.remembered === 1 ? "mudança" : "mudanças"} na memória.` : "Nada novo para guardar na memória.",
        );
        router.refresh(); // the memory panel shows what was kept
      } else notify("error", "A conversa não foi apagada", r.error);
    });
  }


  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">{header}</div>
        <button
          type="button"
          onClick={newConversation}
          disabled={busy || resetting || messages.length === 0}
          title="Apaga esta conversa e começa outra"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition-colors hover:border-gold/60 hover:text-gold-strong disabled:pointer-events-none disabled:opacity-40"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
          {resetting ? "Guardando na memória…" : "Nova conversa"}
        </button>
      </div>
      <div className={`flex flex-col gap-4 ${compact ? "max-h-[32rem] overflow-y-auto pr-1" : ""}`}>
        {messages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => send(s)} disabled={busy} className="chip text-left">
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <ChatMessage key={m.id} message={m} />
        ))}
        {status === "submitted" && <p className="text-sm text-muted">Pensando…</p>}
        {error && <p className="text-sm text-loss">{errorText(error)}</p>}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className={`flex items-end gap-2 ${
          compact
            ? ""
            : // Stays above the phone tab bar while the conversation scrolls.
              "sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 -mx-2 rounded-xl bg-bg/90 p-2 backdrop-blur-lg sm:bottom-4"
        }`}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          rows={2}
          placeholder={placeholder}
          className="input min-h-[2.75rem] flex-1 resize-y"
        />
        {busy ? (
          <button type="button" onClick={() => stop()} className="btn-primary">
            Parar
          </button>
        ) : (
          <button type="submit" disabled={!input.trim()} className="btn-primary">
            Enviar
          </button>
        )}
      </form>
    </div>
  );
}

function ChatMessage({ message }: { message: UIMessage }) {
  if (message.role === "user") {
    const text = message.parts.filter(isTextUIPart).map((p) => p.text).join("\n");
    return (
      <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-surface-2 px-4 py-2 text-sm">
        {text}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {message.parts.map((part, i) => {
        if (isTextUIPart(part)) {
          return part.text.trim() ? <Markdown key={i}>{part.text}</Markdown> : null;
        }
        if (isToolUIPart(part)) {
          const name = getToolName(part);
          if (name === "propor_analise" && part.state === "output-available") {
            const out = part.output as { id: string; markdown: string };
            return <ProposedAnalysis key={i} matchId={out.id} markdown={out.markdown} />;
          }
          const [running, done] = TOOL_LABEL[name] ?? [`Usando ${name}…`, name];
          const failed = part.state === "output-error";
          return (
            <span key={i} className={`text-xs ${failed ? "text-loss" : "text-muted"}`}>
              {failed ? `Falhou: ${running.replace("…", "")}` : part.state === "output-available" ? `✓ ${done}` : running}
            </span>
          );
        }
        return null;
      })}
    </div>
  );
}

function ProposedAnalysis({ matchId, markdown }: { matchId: string; markdown: string }) {
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function save() {
    start(async () => {
      const r = await saveProposedAnalysis(matchId, markdown).catch(() => ({ ok: false as const, error: "Sem conexão." }));
      if (r.ok) {
        setSaved(true);
        notify("success", "Análise salva", "Ela aparece na página da partida.");
      } else notify("error", "Não foi possível salvar a análise", r.error);
    });
  }

  return (
    <div className="card flex flex-col gap-3 border-gold/40 p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-gold">Análise proposta</p>
      <Markdown>{markdown}</Markdown>
      <button type="button" onClick={save} disabled={pending || saved} className="btn-primary self-start">
        {saved ? "✓ Salva" : pending ? "Salvando…" : "Salvar como análise"}
      </button>
    </div>
  );
}
