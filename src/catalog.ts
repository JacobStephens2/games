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

function gameInfo({ slug, title, hook, profile }: CatalogEntry, host?: string) {
  return `
    <h3 class="title" id="${slug}">${title}</h3>
    <span class="hook" id="${slug}-hook">${hook}</span>
    <div class="details">
      <span class="profile" id="${slug}-profile">
        <svg viewBox="0 0 22 16" aria-hidden="true"><use href="${art}#${icons[profile]}"/></svg>
        ${profile}
      </span>
      ${host ? `<span class="host">${host}</span>` : ""}
    </div>`;
}

function gameCard(game: CatalogEntry) {
  const { slug } = game;
  return `
    <li>
      <a href="/${slug}/" aria-labelledby="${slug}" aria-describedby="${slug}-hook ${slug}-profile">
        ${coverArt(slug)}
        <div class="info">${gameInfo(game)}</div>
      </a>
    </li>`;
}

function externalCard(game: ExternalGame) {
  const { slug, url, genre } = game;
  return `
    <li>
      <a href="${url}" target="_blank" rel="noopener" aria-labelledby="${slug}"
         aria-describedby="${slug}-genre ${slug}-hook ${slug}-profile external-note">
        <div class="info">
          <span class="genre" id="${slug}-genre">${genre}</span>
          ${gameInfo(game, new URL(url).host)}
        </div>
      </a>
    </li>`;
}

const releases = document.getElementById("releases")!;
releases.innerHTML = newReleases.map(({ slug, title }) => `
  <li>
    <a href="/${slug}/" aria-describedby="${slug}-hook ${slug}-profile">
      ${coverArt(slug)}
      <h3 class="title">${title}</h3>
    </a>
  </li>`).join("");

// Native Tab navigation can leave a partially visible cover clipped at the edge.
releases.addEventListener("focusin", ({ target }) => {
  if (target instanceof HTMLAnchorElement && target.matches(":focus-visible")) {
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
});

document.getElementById("playable")!.innerHTML = playable.map(gameCard).join("");
document.getElementById("upcoming")!.innerHTML = upcoming.map(gameCard).join("");
document.getElementById("external")!.innerHTML = externalGames.map(externalCard).join("");
// Once every Genre Slice is live there is nothing left to tease.
document.getElementById("upcoming")!.closest("section")!.hidden = upcoming.length === 0;
