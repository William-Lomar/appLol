import { getFavorites } from "@/lib/favorites";
import { getPickerData } from "@/lib/picker";
import { FavoritesEditor } from "./FavoritesEditor";

export const metadata = { title: "Favoritos · LoL Painel" };

export default async function FavoritesPage() {
  const [picker, favorites] = await Promise.all([getPickerData(), getFavorites()]);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Favoritos</h1>
        <p className="mt-1 text-sm text-muted">
          Os campeões de cada rota que entram na comparação da tela de Matchup. Toque em um campeão para ver a build completa. Arraste pela alça (⋮⋮) para reordenar; tudo é salvo automaticamente.
        </p>
        <p className="mt-2 text-xs text-muted">
          O selo é o tier do campeão naquela rota no meta atual do OP.GG: OP › S › A › B › C. “–” quer dizer que ele
          está fora da lista de meta da rota.
        </p>
      </div>
      <FavoritesEditor picker={picker} initial={favorites} />
    </div>
  );
}
