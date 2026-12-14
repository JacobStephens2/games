import art from "../art.svg";
import "./touch.css";

/** A phone or tablet with no mouse or trackpad, which cannot play a Laptop + Mouse Genre Slice. */
export function touchOnly() {
  return navigator.maxTouchPoints > 0 && !matchMedia("(any-pointer: fine)").matches;
}

export function laptopRequired(title: string) {
  return `${title} requires a laptop and mouse. Visit the Catalog to find games you can play on your phone.`;
}

/**
 * Shows a Laptop + Mouse Genre Slice's notice for touch-only visitors: its cover art, the
 * laptop-required sentence and a Back to Catalog link. The slice hides its own game UI.
 */
export function mountLaptopNotice(container: HTMLElement, { slug, title }: { slug: string; title: string }) {
  const notice = document.createElement("main");
  notice.className = "laptop-notice";
  notice.innerHTML = `
    <section>
      <svg viewBox="0 0 112 56" aria-hidden="true"><use href="${art}#${slug}"/></svg>
      <h1></h1>
      <p></p>
      <a href="/">Back to Catalog</a>
    </section>`;
  notice.querySelector("h1")!.textContent = title;
  notice.querySelector("p")!.textContent = laptopRequired(title);
  container.prepend(notice);
  return notice;
}
