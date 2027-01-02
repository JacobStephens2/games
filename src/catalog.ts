import { hasStar, remixPrefix, remixes } from "./kit/remix";
import { getSeed } from "./kit/seed";
import { touchOnly } from "./kit/touch";
import art from "./art.svg";
import "./catalog.css";
import { mountSignup } from "./catalog-signup";
import { type CatalogEntry, type ExternalGame, externalGames, newReleases, playable, previewPath, upcoming } from "./games";
import { mountCatalogPreviews, mountHoverPreview } from "./catalog-previews";
import { mountVote } from "./kit/vote-controls";
import { connectVotes } from "./kit/votes";
import { activityMetric, createCatalogOrder } from "./catalog-order";
import { hasBoard } from "./leaderboards";
import { mountLeaderboard } from "./kit/leaderboard";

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

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

function gameDates({ slug, published, updated }: CatalogEntry) {
  if (!published) return "";
  const date = (label: string, day: string) =>
    `<span>${label} <time datetime="${day}">${dateFormat.format(new Date(day))}</time></span>`;
  return `<div class="game-dates" id="${slug}-dates">
    ${date("Published", published)}
    ${updated ? date("Updated", updated) : ""}
  </div>`;
}

function gameInfo(game: CatalogEntry, host?: string) {
  const { slug, title, hook, techStack, profile } = game;
  return `
    <h3 class="title" id="${slug}">${title}</h3>
    <span class="hook" id="${slug}-hook">${hook}</span>
    ${gameDates(game)}
    ${techChips(slug, techStack)}
    <div class="details">
      <span class="profile" id="${slug}-profile">
        <svg viewBox="0 0 22 16" aria-hidden="true"><use href="${art}#${icons[profile]}"/></svg>
        ${profile}
      </span>
      ${host ? `<span class="host">${host}</span>` : ""}
    </div>`;
}

mountSignup();

const touch = touchOnly();
function remixLink({ slug, title, profile }: CatalogEntry) {
  const remix = remixes[slug];
  if (!remix || (touch && profile === "Laptop + Mouse")) return "";
  return `
      <a class="remix-link" href="/${slug}/?seed=${remixPrefix}${getSeed(location.origin)}" data-game-slug="${slug}"
         aria-label="Play remix of ${title}" aria-describedby="${slug}-remix-info">
        <span aria-hidden="true">☆</span> Remix
      </a>
      <span class="remix-tip" role="tooltip" id="${slug}-remix-info">
        <strong>${remix.name}<span class="star-status"></span></strong> ${remix.rule}
      </span>`;
}

function gameCard(game: CatalogEntry | ExternalGame, hasPreview: boolean) {
  const { slug, genre } = game;
  const { link, note, host } = "url" in game
    ? { link: `href="${game.url}" target="_blank" rel="noopener"`, note: " external-note", host: new URL(game.url).host }
    : { link: `href="/${slug}/"`, note: "", host: undefined };
  const dates = game.published ? ` ${slug}-dates` : "";
  const described = `${slug}-genre ${slug}-hook${dates} ${slug}-tech ${slug}-profile${note}`;
  const cover = coverArt(slug);
  return `
    <li>
      <div class="card-main">
        <a class="game-link" ${link} data-game-slug="${slug}" aria-labelledby="${slug}" aria-describedby="${described}">
          ${hasPreview ? `<div class="card-cover">${cover}<img class="card-preview" alt="" decoding="async"></div>` : cover}
          <div class="info">
            <span class="genre" id="${slug}-genre">${genre}</span>
            ${gameInfo(game, host)}
          </div>
        </a>
        ${hasPreview && !("url" in game) ? remixLink(game) : ""}
      </div>
      ${hasPreview ? `<button class="preview-button" type="button" aria-label="Preview ${game.title}" aria-haspopup="dialog">Preview</button>` : ""}
    </li>`;
}

const releases = document.getElementById("releases")!;
releases.innerHTML = newReleases.map(game => {
  const { slug, title } = game;
  const { link, note } = "url" in game
    ? { link: `href="${game.url}" target="_blank" rel="noopener"`, note: " external-note" }
    : { link: `href="/${slug}/"`, note: "" };
  return `
  <li>
    <a ${link} data-game-slug="${slug}" aria-describedby="${slug}-hook ${slug}-profile${note}">
      <div class="card-cover">${coverArt(slug)}<img class="card-preview" alt="" decoding="async"></div>
      <h3 class="title">${title}</h3>
    </a>
  </li>`;
}).join("");
// Like the Play now cards, a New cover shows its gameplay Preview under the mouse or keyboard focus.
newReleases.forEach((game, index) => mountHoverPreview(releases.children[index] as HTMLElement, previewPath(game)));

const previous = document.getElementById("previous-releases")!;
const next = document.getElementById("next-releases")!;
function updateReleaseButtons() {
  const end = releases.scrollWidth - releases.clientWidth;
  // Keep focus on the button when reaching either end of the row.
  previous.ariaDisabled = String(releases.scrollLeft <= 1);
  next.ariaDisabled = String(releases.scrollLeft >= end - 1);
}
for (const [button, direction] of [[previous, -1], [next, 1]] as const) {
  button.addEventListener("click", () => {
    if (button.ariaDisabled === "true") return;
    releases.scrollBy({
      left: direction * releases.clientWidth,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  });
}
releases.addEventListener("scroll", updateReleaseButtons);
new ResizeObserver(updateReleaseButtons).observe(releases);

// Native Tab navigation can leave a partially visible cover clipped at the edge.
releases.addEventListener("focusin", ({ target }) => {
  if (target instanceof HTMLAnchorElement && target.matches(":focus-visible")) {
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
});

function renderCards(grid: HTMLElement, entries: CatalogEntry[], hasPreview: boolean) {
  grid.innerHTML = entries.map(game => gameCard(game, hasPreview)).join("");
  return new Map(entries.map((game, index) => [game, grid.children[index] as HTMLElement]));
}

// External Games follow the Genre Slices in the one Play now grid and open in a new tab.
const games = [...playable, ...externalGames];
const grid = document.getElementById("playable")!;
const cards = renderCards(grid, games, true);
const upcomingGrid = document.getElementById("upcoming")!;
const upcomingCards = renderCards(upcomingGrid, upcoming, false);
mountCatalogPreviews(cards);

const remixLinks = grid.querySelectorAll<HTMLAnchorElement>(".remix-link");
function refreshStars() {
  for (const link of remixLinks) {
    const won = hasStar(link.dataset.gameSlug!);
    link.querySelector("span")!.textContent = won ? "★" : "☆";
    link.parentElement!.querySelector(".star-status")!.textContent = won ? " · Star earned" : "";
  }
}
refreshStars();
window.addEventListener("pageshow", refreshStars);
window.addEventListener("storage", refreshStars);

for (const link of remixLinks) {
  const reset = () => link.classList.remove("dismissed");
  link.addEventListener("pointerenter", reset);
  link.addEventListener("focus", reset);
}
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  for (const link of remixLinks) {
    if (link.matches(":hover, :focus-visible")) link.classList.add("dismissed");
  }
});
const votes = connectVotes();
function recordCardLaunch(event: MouseEvent) {
  // Click covers pointer, touch and keyboard activation. Middle-click opens a background tab.
  const activationButton = event.type === "auxclick" ? 1 : 0;
  if (event.defaultPrevented || event.button !== activationButton || !(event.target instanceof Element)) return;
  const slug = event.target.closest<HTMLAnchorElement>("a[data-game-slug]")?.dataset.gameSlug;
  if (slug) void votes.recordLaunch(slug);
}
for (const container of [releases, grid, document.getElementById("preview-sheet")!]) {
  container.addEventListener("click", recordCardLaunch);
  container.addEventListener("auxclick", recordCardLaunch);
}
const activity = new Map<string, HTMLElement>();
for (const [game, card] of cards) {
  const count = document.createElement("span");
  count.className = "launches";
  mountVote(card, { ...game, activityCount: count }, votes);
  activity.set(game.slug, count);
  if (hasBoard(game.slug)) mountLeaderboard(card, game.slug, "original");
}

const order = document.querySelector<HTMLSelectElement>("#order-by")!;
const ordering = createCatalogOrder(games);
const metrics = {
  launches: ["launch", "launches", "Catalog clicks plus tracked page loads outside the catalog"],
  clicks: ["click", "clicks", "Clicks from the catalog"],
  loads: ["load", "loads", "Tracked game page loads outside the catalog"],
} as const;

votes.ready.then(ready => {
  if (!ready) return;
  ordering.loadVotes(votes.tally);
  sortCatalog();
});

function showActivity(metric: keyof typeof metrics) {
  const [one, many, description] = metrics[metric];
  for (const [slug, label] of activity) {
    const tally = votes.tally(slug);
    const count = tally?.[metric];
    label.title = description;
    if (count === undefined) {
      label.textContent = tally ? "No data" : "";
    } else {
      label.textContent = `${count} ${count === 1 ? one : many}`;
    }
  }
}

function sortCatalog() {
  showActivity(activityMetric(order.value) ?? "launches");
  const ranked = ordering.ordered(order.value).map(game => cards.get(game)!);
  if (ranked.every((card, index) => card === grid.children[index])) return;
  // Moving a card drops the focus inside it, so give it back.
  const focused = document.activeElement;
  grid.append(...ranked);
  if (focused instanceof HTMLElement && grid.contains(focused)) focused.focus();
}

async function refreshGameDates() {
  let dates: unknown;
  try {
    const response = await fetch("/catalog-data/game-updates.json", { cache: "no-cache" });
    if (!response.ok) return;
    dates = await response.json();
  } catch {
    return;
  }

  for (const { game, day } of ordering.applyUpdates(dates)) {
    const card = cards.get(game)!;
    card.querySelector(".game-dates")!.outerHTML = gameDates({ ...game, updated: day });
  }
  sortCatalog();
}

const search = document.querySelector<HTMLInputElement>("search input")!;
const playCount = document.getElementById("play-count")!;
const results = document.getElementById("filter-count")!;
const clearSearch = document.getElementById("clear-search")!;

function searchText(text: string) {
  return text.toLowerCase().replaceAll(".", "");
}

// Arcade Studio ships independently. Keep the header link even without the search feed.
const arcadeLink = document.querySelector<HTMLAnchorElement>("#arcade-link")!;
const arcadeResults = document.getElementById("arcade-results")!;
async function loadArcade() {
  try {
    const response = await fetch("/catalog-data/arcade.json", { cache: "no-cache" });
    if (!response.ok) return;
    const games = await response.json();
    if (!Array.isArray(games)) return;
    for (const game of games) {
      if (!game || typeof game.title !== "string" || typeof game.slug !== "string" || !/^[a-z0-9-]+$/.test(game.slug)
        || !/^covers\/[a-z0-9-]+\.(png|svg)$/.test(game.cover)) continue;
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = arcadeLink.href + game.slug + "/";
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.src = arcadeLink.href + game.cover;
      const label = document.createElement("span");
      label.textContent = game.title;
      const genre = document.createElement("small");
      genre.textContent = game.genre;
      label.append(genre);
      link.append(image, label);
      item.append(link);
      item.dataset.search = searchText(["Arcade Studio", game.title, game.category, game.genre, game.tech].join(" "));
      arcadeResults.append(item);
    }
    const size = arcadeResults.childElementCount;
    if (size) arcadeLink.querySelector("span")!.textContent = size === 1 ? "1 game" : size + " games";
    filterCatalog();
  } catch {
    // Search still works for games bundled with the Catalog.
  }
}

function filterArcade(terms: string[]) {
  let count = 0;
  for (const item of arcadeResults.querySelectorAll("li")) {
    item.hidden = !terms.length || !terms.every(term => item.dataset.search!.includes(term));
    if (!item.hidden) count++;
  }
  arcadeResults.closest("section")!.hidden = !count;
  return count;
}

function filterCatalog() {
  const terms = searchText(search.value).split(/\s+/).filter(Boolean);
  const filtering = terms.length > 0;

  // Keep the ranked cards in place so Votes, Feedback drafts and Previews survive filtering.
  function filterGrid(list: HTMLElement, entries: Map<CatalogEntry, HTMLElement>) {
    let count = 0;
    for (const [game, card] of entries) {
      const text = searchText([game.title, game.genre, ...game.techStack, game.profile].join(" "));
      card.hidden = !terms.every(term => text.includes(term));
      if (!card.hidden) count++;
    }
    list.closest("section")!.hidden = count === 0;
    return count;
  }

  // Keep the New shortcuts out of the way of search results and custom orders.
  releases.closest("section")!.hidden = filtering || order.value !== "votes";
  const playableMatches = filterGrid(grid, cards);
  playCount.textContent = filtering ? `${playableMatches} of ${cards.size}` : String(cards.size);
  const count = playableMatches + filterGrid(upcomingGrid, upcomingCards) + filterArcade(terms);
  const summary = count === 0 ? "No games found" : count === 1 ? "1 game" : `${count} games`;
  results.classList.toggle("visually-hidden", count > 0);
  results.textContent = filtering ? summary : "";
  clearSearch.hidden = !filtering;
}

order.addEventListener("change", () => {
  sortCatalog();
  filterCatalog();
});
search.addEventListener("input", filterCatalog);
clearSearch.addEventListener("click", () => {
  search.value = "";
  filterCatalog();
  search.focus();
});
sortCatalog();
filterCatalog();
void refreshGameDates();
void loadArcade();
