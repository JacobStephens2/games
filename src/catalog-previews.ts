import { type CatalogEntry, type ExternalGame, previewPath } from "./games";

export function mountCatalogPreviews(cards: ReadonlyMap<CatalogEntry | ExternalGame, HTMLElement>) {
  const sheet = document.querySelector<HTMLDialogElement>("#preview-sheet")!;
  const heading = sheet.querySelector("h3")!;
  const screenshot = sheet.querySelector("img")!;
  const play = sheet.querySelector("a")!;
  const description = sheet.querySelector<HTMLElement>("#preview-remix")!;
  const playRemix = sheet.querySelector<HTMLAnchorElement>(".preview-variation")!;
  let opener: HTMLButtonElement | undefined;

  sheet.addEventListener("close", () => opener?.focus({ preventScroll: true }));

  for (const [game, card] of cards) {
    const link = card.querySelector<HTMLAnchorElement>(".game-link")!;
    const button = card.querySelector<HTMLButtonElement>(".preview-button")!;
    const source = previewPath(game);
    mountHoverPreview(card, source);

    button.addEventListener("click", () => {
      opener = button;
      heading.textContent = `${game.title} Preview`;
      screenshot.alt = `${game.title} gameplay`;
      screenshot.src = source;
      play.setAttribute("href", link.getAttribute("href")!);
      for (const attribute of ["target", "rel", "data-game-slug"]) {
        const value = link.getAttribute(attribute);
        if (value === null) play.removeAttribute(attribute);
        else play.setAttribute(attribute, value);
      }
      const remix = card.querySelector<HTMLAnchorElement>(".remix-link");
      description.hidden = playRemix.hidden = !remix;
      play.textContent = remix ? "Original" : "Play";
      if (remix) {
        const tip = card.querySelector(".remix-tip")!;
        description.replaceChildren(...tip.cloneNode(true).childNodes);
        playRemix.setAttribute("href", remix.getAttribute("href")!);
        playRemix.dataset.gameSlug = game.slug;
      }
      sheet.showModal();
    });
  }
}

/**
 * Swaps a card's cover for its gameplay Preview while a mouse rests on it or the link has keyboard focus. The
 * full view uses the same file as a gameplay cover. Illustrated cards request it on first hover or focus.
 */
export function mountHoverPreview(card: HTMLElement, source: string) {
  const link = card.querySelector("a")!;
  const image = card.querySelector<HTMLImageElement>(".card-preview")!;
  let previewTimer = 0;
  const queuePreview = () => {
    if (image.hasAttribute("src")) return;
    window.clearTimeout(previewTimer);
    // A quick pass over a card or immediate Play activation needs no Preview request.
    previewTimer = window.setTimeout(() => {
      if (!card.classList.contains("is-preview-hovered") && !link.matches(":focus-visible")) return;
      image.src = source;
      void image.decode().then(
        () => image.classList.add("is-loaded"),
        () => image.removeAttribute("src"),
      );
    }, 150);
  };

  link.addEventListener("pointerenter", event => {
    if (event.pointerType === "touch") return;
    card.classList.add("is-preview-hovered");
    queuePreview();
  });
  link.addEventListener("pointerleave", () => card.classList.remove("is-preview-hovered"));
  link.addEventListener("focus", queuePreview);
  link.addEventListener("click", () => window.clearTimeout(previewTimer));
}
