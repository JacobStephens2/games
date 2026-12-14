interface ShareCard {
  title: string;
  seed: string;
  metrics: readonly string[];
  url: string;
}

export function formatShareCard({ title, seed, metrics, url }: ShareCard) {
  const link = new URL(url);
  link.searchParams.set("seed", seed);
  return [title, `Seed: ${seed}`, ...metrics, link.href].join("\n");
}

export function mountShareCard(container: HTMLElement, card: ShareCard) {
  const text = formatShareCard(card);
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
  const fallback = document.createElement("textarea");
  fallback.setAttribute("aria-label", "Share Card");
  fallback.readOnly = true;
  fallback.hidden = true;
  fallback.value = text;
  fallback.rows = card.metrics.length + 3;
  container.append(copy, whatsapp, status, fallback);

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
