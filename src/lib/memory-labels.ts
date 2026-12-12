/** Memory categories and their labels (shared by the server and the memory panel). */
export const MEMORY_CATEGORIES = ["forte", "fraco", "preferencia", "objetivo", "observacao"] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export const MEMORY_LABEL: Record<MemoryCategory, string> = {
  forte: "Pontos fortes",
  fraco: "Pontos fracos",
  preferencia: "Preferências e campeões",
  objetivo: "Objetivos",
  observacao: "Observações",
};

export type MemoryItem = { id: number; categoria: MemoryCategory; texto: string; atualizada_em: string };
