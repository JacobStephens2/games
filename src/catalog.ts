import art from "./art.svg";
import "./catalog.css";
import { type CatalogEntry, type ExternalGame, externalGames, newReleases, playable, upcoming } from "./games";

const icons = { "Laptop + Mouse": "laptop", Phone: "phone", Either: "either" };

function coverArt(slug: string) {
  return `
    <svg class="art" viewBox="0 0 112 56" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <use href="${art}#${slug}"/>
    </svg>`;
}

function gameCard(game: CatalogEntry | ExternalGame) {
  const { slug, title, hook, profile } = game;
  const external = "url" in game;
  const description = external ? `${slug}-genre ${slug}-hook ${slug}-profile external-note` : `${slug}-hook ${slug}-profile`;
  return `
    <li>
      <a href="${external ? game.url : `/${slug}/`}" ${external ? 'target="_blank" rel="noopener"' : ""}
         aria-labelledby="${slug}" aria-describedby="${description}">
        ${external ? "" : coverArt(slug)}
        <div class="info">
          ${external ? `<span class="genre" id="${slug}-genre">${game.genre}</span>` : ""}
          <h3 class="title" id="${slug}">${title}</h3>
          <span class="hook" id="${slug}-hook">${hook}</span>
          <div class="details">
            <span class="profile" id="${slug}-profile">
              <svg viewBox="0 0 22 16" aria-hidden="true"><use href="${art}#${icons[profile]}"/></svg>
              ${profile}
            </span>
            ${external ? `<span class="host">${new URL(game.url).host}</span>` : ""}
          </div>
        </div>
      </a>
    </li>`;
}

document.getElementById("releases")!.innerHTML = newReleases.map(({ slug, title }) => `
  <li>
    <a href="/${slug}/" aria-describedby="${slug}-hook ${slug}-profile">
      ${coverArt(slug)}
      <h3 class="title">${title}</h3>
    </a>
  </li>`).join("");

document.getElementById("playable")!.innerHTML = playable.map(gameCard).join("");
document.getElementById("upcoming")!.innerHTML = upcoming.map(gameCard).join("");
document.getElementById("external")!.innerHTML = externalGames.map(gameCard).join("");
// Once every Genre Slice is live there is nothing left to tease.
document.getElementById("upcoming")!.closest("section")!.hidden = upcoming.length === 0;
