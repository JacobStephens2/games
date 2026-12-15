import art from "./art.svg";
import "./catalog.css";
import { type CatalogEntry, type ExternalGame, externalGames, newReleases, playable, upcoming } from "./games";
import { mountVote } from "./kit/vote-controls";
import { connectVotes, rankByVotes } from "./kit/votes";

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

function gameCard(game: CatalogEntry | ExternalGame) {
  const { slug } = game;
  const { link, genre, note, host } = "url" in game
    ? {
      link: `href="${game.url}" target="_blank" rel="noopener"`,
      genre: `<span class="genre" id="${slug}-genre">${game.genre}</span>`,
      note: " external-note",
      host: new URL(game.url).host,
    }
    : { link: `href="/${slug}/"`, genre: "", note: "", host: undefined };
  const described = `${genre ? `${slug}-genre ` : ""}${slug}-hook ${slug}-profile${note}`;
  return `
    <li>
      <a ${link} data-game-slug="${slug}" aria-labelledby="${slug}" aria-describedby="${described}">
        ${coverArt(slug)}
        <div class="info">${genre}${gameInfo(game, host)}</div>
      </a>
    </li>`;
}

const releases = document.getElementById("releases")!;
releases.innerHTML = newReleases.map(({ slug, title }) => `
  <li>
    <a href="/${slug}/" data-game-slug="${slug}" aria-describedby="${slug}-hook ${slug}-profile">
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
grid.innerHTML = games.map(gameCard).join("");
const cards = new Map(games.map((game, index) => [game, grid.children[index] as HTMLElement]));
const votes = connectVotes();
function recordCardLaunch(event: MouseEvent) {
  // Click covers pointer, touch and keyboard activation. Middle-click opens a background tab.
  const activationButton = event.type === "auxclick" ? 1 : 0;
  if (event.defaultPrevented || event.button !== activationButton || !(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>("a[data-game-slug]");
  const slug = link?.dataset.gameSlug;
  if (!link || !slug) return;
  const sameTab = event.type === "click" && !link.target
    && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
  void votes.recordLaunch(slug, sameTab);
}
for (const list of [releases, grid]) {
  list.addEventListener("click", recordCardLaunch);
  list.addEventListener("auxclick", recordCardLaunch);
}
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
document.getElementById("upcoming")!.innerHTML = upcoming.map(gameCard).join("");
// Once every Genre Slice is live there is nothing left to tease.
document.getElementById("upcoming")!.closest("section")!.hidden = upcoming.length === 0;
