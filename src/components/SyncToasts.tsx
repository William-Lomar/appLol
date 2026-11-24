import { ServerToast } from "./Toasts";

/** Toasts for the background "save new matches" step done when a page loads. */
export function SyncToasts({ stored, error }: { stored: number; error?: string }) {
  if (error) {
    return <ServerToast id="sync-matches" kind="error" title="Erro ao salvar partidas novas" description={error} />;
  }
  if (stored > 0) {
    return (
      <ServerToast
        id={`sync-matches-${stored}`}
        kind="success"
        title={stored === 1 ? "1 partida nova salva" : `${stored} partidas novas salvas`}
      />
    );
  }
  return null;
}
