import { getDDragonVersion } from "@/lib/ddragon";
import { getFavorites } from "@/lib/favorites";
import { getChampions } from "@/lib/opgg/api";
import { FavoritesEditor } from "./FavoritesEditor";

export const metadata = { title: "Favoritos · LoL Painel" };

export default async function FavoritesPage() {
  const [champions, version, favorites] = await Promise.all([
    getChampions(),
    getDDragonVersion(),
    getFavorites(),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Favoritos</h1>
        <p className="mt-1 text-sm text-muted">
          Os campeões de cada rota que entram na comparação da tela de Matchup.
        </p>
      </div>
      <FavoritesEditor
        champions={champions.map(({ id, key, name }) => ({ id, key, name }))}
        version={version}
        initial={favorites}
      />
    </div>
  );
}
