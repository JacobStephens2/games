import { isRemix, remixes, winStar } from "./remix";
import { hasBoard } from "../leaderboards";
import { mountLeaderboard } from "./leaderboard";

interface ShareCard {
  title: string;
  seed: string;
  metrics: readonly string[];
  url: string;
}

// Each Share Card field is one line. A Seed comes from the link a player opened, so a
// crafted Seed could otherwise add a forged result or link line to the shared text.
const lineBreaks = /[\r\n\u000b\u000c\u0085\u2028\u2029]+/g;
const oneLine = (text: string) => text.replace(lineBreaks, " ");

export function formatShareCard({ title, seed, metrics, url }: ShareCard) {
  const link = new URL(url);
  link.searchParams.set("seed", seed);
  // ?audio=classic is for the owner's A/B listening; a friend should hear the game as shipped.
  link.searchParams.delete("audio");
  const remix = remixes[link.pathname.split("/")[1]];
  if (isRemix(seed) && remix) title += " · Remix · " + remix.name;
  return [title, `Seed: ${seed}`, ...metrics].map(oneLine).concat(link.href).join("\n");
}

export function mountShareCard(container: HTMLElement, card: ShareCard & { won: boolean; score: number | null }) {
  const text = formatShareCard(card);
  const slug = new URL(card.url).pathname.split("/")[1];
  if (isRemix(card.seed) && remixes[slug]) {
    const badge = document.createElement("p");
    badge.className = "remix-result";
    badge.textContent = remixes[slug].name + " · ";
    if (card.won) {
      const star = document.createElement("span");
      star.className = "earned-star";
      star.textContent = "★";
      badge.append(star, winStar(slug) ? " Star earned" : " Won · storage unavailable");
    } else {
      const original = document.createElement("a");
      original.href = `/${slug}/`;
      original.textContent = "Play original";
      badge.append("☆ Try again or ", original);
    }
    container.append(badge);
  }
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy Share Card";

  const whatsapp = document.createElement("a");
  whatsapp.textContent = "Share on WhatsApp";
  whatsapp.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  whatsapp.target = "_blank";
  whatsapp.rel = "noopener";

  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.setAttribute("aria-label", "Share Card status");
  const fallback = document.createElement("textarea");
  fallback.setAttribute("aria-label", "Share Card");
  fallback.readOnly = true;
  fallback.hidden = true;
  fallback.value = text;
  fallback.rows = card.metrics.length + 3;
  container.append(copy, whatsapp, status, fallback);
  if (card.score !== null && hasBoard(slug)) {
    mountLeaderboard(container, slug, isRemix(card.seed) ? "remix" : "original", { won: card.won, score: card.score });
  }

  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      fallback.hidden = true;
      status.textContent = "Share Card copied.";
    } catch {
      status.textContent = "Copy the selected Share Card to share it.";
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
    }
  });
}
