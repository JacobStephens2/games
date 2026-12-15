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
    const image = card.querySelector("img")!;
    const button = card.querySelector("button")!;
    const source = previewPath(game);
    const load = () => {
      if (!image.hasAttribute("src")) image.src = source;
    };

    image.addEventListener("load", () => image.classList.add("is-loaded"));
    card.addEventListener("pointerenter", event => {
      if (event.pointerType === "touch") return;
      card.classList.add("is-preview-hovered");
      load();
    });
    card.addEventListener("pointerleave", () => card.classList.remove("is-preview-hovered"));
    link.addEventListener("focus", () => {
      if (link.matches(":focus-visible")) load();
    });

    button.addEventListener("click", () => {
      opener = button;
      heading.textContent = `${game.title} Preview`;
      screenshot.alt = `${game.title} gameplay`;
      screenshot.src = source;
      play.setAttribute("href", link.getAttribute("href")!);
      for (const attribute of ["target", "rel"]) {
        const value = link.getAttribute(attribute);
        if (value === null) play.removeAttribute(attribute);
        else play.setAttribute(attribute, value);
      }
      sheet.showModal();
    });
  }
}
