import { gameInfo, upcoming } from "./games";

const slug = location.pathname.split("/")[1];
const game = upcoming.find(game => game.slug === slug)!;
document.querySelector("article")!.innerHTML = gameInfo(game, "h1");
