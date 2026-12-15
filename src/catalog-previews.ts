import { type CatalogEntry, type ExternalGame, previewPath } from "./games";

export function mountCatalogPreviews(cards: ReadonlyMap<CatalogEntry | ExternalGame, HTMLElement>) {
  const sheet = document.querySelector<HTMLDialogElement>("#preview-sheet")!;
  const heading = sheet.querySelector("h3")!;
  const screenshot = sheet.querySelector("img")!;
  const play = sheet.querySelector("a")!;
  let opener: HTMLButtonElement | undefined;

  sheet.addEventListener("close", () => opener?.focus({ preventScroll: true }));

  for (const [game, card] of cards) {
    const link = card.querySelector("a")!;
    const image = card.querySelector<HTMLImageElement>(".card-preview")!;
    const button = card.querySelector<HTMLButtonElement>(".preview-button")!;
    const source = previewPath(game);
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

    card.addEventListener("pointerenter", event => {
      if (event.pointerType === "touch") return;
      card.classList.add("is-preview-hovered");
      queuePreview();
    });
    card.addEventListener("pointerleave", () => card.classList.remove("is-preview-hovered"));
    link.addEventListener("focus", queuePreview);
    link.addEventListener("click", () => window.clearTimeout(previewTimer));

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
      sheet.showModal();
    });
  }
}
