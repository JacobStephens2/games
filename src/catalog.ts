import art from "./art.svg";
import "./catalog.css";
import { type CatalogEntry, type ExternalGame, externalGames, newReleases, playable, upcoming } from "./games";
import { mountCatalogPreviews } from "./catalog-previews";
import { mountVote } from "./kit/vote-controls";
import { connectVotes, rankByVotes } from "./kit/votes";

const icons = { "Laptop + Mouse": "laptop", Phone: "phone", Either: "either" };

function coverArt(slug: string) {
  return `
    <svg class="art" viewBox="0 0 112 56" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <use href="${art}#${slug}"/>
    </svg>`;
}

function techChips(slug: string, techStack: CatalogEntry["techStack"]) {
  const chips = techStack
    .map(tag => `<span class="tech-chip">${tag}</span>`)
    .join(`<span class="visually-hidden">, </span>`);
  return `<div class="tech" id="${slug}-tech"><span class="visually-hidden">Built with </span>${chips}</div>`;
}

function gameInfo({ slug, title, hook, techStack, profile }: CatalogEntry, host?: string) {
  return `
    <h3 class="title" id="${slug}">${title}</h3>
    <span class="hook" id="${slug}-hook">${hook}</span>
    ${techChips(slug, techStack)}
    <div class="details">
      <span class="profile" id="${slug}-profile">
        <svg viewBox="0 0 22 16" aria-hidden="true"><use href="${art}#${icons[profile]}"/></svg>
        ${profile}
      </span>
      ${host ? `<span class="host">${host}</span>` : ""}
    </div>`;
}

function gameCard(game: CatalogEntry | ExternalGame, hasPreview: boolean) {
  const { slug, genre } = game;
  const { link, note, host } = "url" in game
    ? { link: `href="${game.url}" target="_blank" rel="noopener"`, note: " external-note", host: new URL(game.url).host }
    : { link: `href="/${slug}/"`, note: "", host: undefined };
  const described = `${slug}-genre ${slug}-hook ${slug}-tech ${slug}-profile${note}`;
  const cover = coverArt(slug);
  return `
    <li>
      <a ${link} aria-labelledby="${slug}" aria-describedby="${described}">
        ${hasPreview ? `<div class="card-cover">${cover}<img class="card-preview" alt="" decoding="async"></div>` : cover}
        <div class="info">
          <span class="genre" id="${slug}-genre">${genre}</span>
          ${gameInfo(game, host)}
        </div>
      </a>
      ${hasPreview ? `<button class="preview-button" type="button" aria-label="Preview ${game.title}" aria-haspopup="dialog">Preview</button>` : ""}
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

// External Games follow the Genre Slices in the one Play now grid and open in a new tab.
const games = [...playable, ...externalGames];
const grid = document.getElementById("playable")!;
grid.innerHTML = games.map(game => gameCard(game, true)).join("");
const cards = new Map(games.map((game, index) => [game, grid.children[index] as HTMLElement]));
mountCatalogPreviews(cards);
const votes = connectVotes();
for (const [game, card] of cards) mountVote(card, game, votes);
// Rank once, as the Vote tallies arrive. A Vote cast afterwards changes its counts in place and
// the order on the next visit, so a card never moves out from under the pointer that pressed it.
votes.ready.then(ready => {
  if (!ready) return;
  const ranked = rankByVotes(games, votes.tally).map(game => cards.get(game)!);
  if (ranked.every((card, index) => card === grid.children[index])) return;
  // Moving a card drops the focus inside it, so give it back.
  const focused = document.activeElement;
  grid.append(...ranked);
  if (focused instanceof HTMLElement && grid.contains(focused)) focused.focus();
});
document.getElementById("upcoming")!.innerHTML = upcoming.map(game => gameCard(game, false)).join("");
// Once every Genre Slice is live there is nothing left to tease.
document.getElementById("upcoming")!.closest("section")!.hidden = upcoming.length === 0;
