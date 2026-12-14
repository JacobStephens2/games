import { type CatalogEntry, gameInfo, playable, upcoming } from "./games";

function listGames(id: string, games: CatalogEntry[]) {
  document.getElementById(id)!.innerHTML = games.map(game => `
    <li>
      <a href="/${game.slug}/" aria-labelledby="${game.slug}"
         aria-describedby="${game.slug}-hook ${game.slug}-profile">
        ${gameInfo(game, "h3")}
      </a>
    </li>`).join("");
}

listGames("playable", playable);
listGames("upcoming", upcoming);
