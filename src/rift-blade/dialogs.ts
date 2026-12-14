import { mountShareCard } from "../kit/share";
import { relicDetails, type Relic } from "./relics";
import { rounds, type Run } from "./simulation";

function relicLabel(name: string, level: number) {
  return level > 1 ? `${name} ×${level}` : name;
}

function addRelicIcon(element: HTMLElement, relic: Relic) {
  const { color, path } = relicDetails[relic];
  element.style.setProperty("--accent", color);
  element.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${path}"/></svg>`;
}

export function showDraft(dialog: HTMLDialogElement, run: Run, select: (relic: Relic) => void) {
  dialog.querySelector(".eyebrow")!.textContent = `Round ${run.round} cleared`;
  const choices = run.draft.map(relic => {
    const button = document.createElement("button");
    addRelicIcon(button, relic);
    const level = (run.relics[relic] ?? 0) + 1;
    const name = document.createElement("strong");
    name.textContent = relicLabel(relic, level);
    button.append(name, relicDetails[relic].description);
    button.addEventListener("click", () => {
      dialog.close();
      select(relic);
    });
    return button;
  });
  dialog.querySelector("#choices")!.replaceChildren(...choices);
  dialog.showModal();
}

export function relicBadges(run: Run) {
  const entries = Object.entries(run.relics) as [Relic, number][];
  if (!entries.length) return null;
  const list = document.createElement("ul");
  list.className = "relics";
  for (const [name, stacks] of entries) {
    const badge = document.createElement("li");
    addRelicIcon(badge, name);
    const count = document.createElement("strong");
    count.textContent = `×${stacks}`;
    badge.append(name + " ", count);
    list.append(badge);
  }
  return list;
}

const losses = {
  pit: "You fell into a pit.",
  ring: "The ring closed on you.",
  shot: "A rival blade caught you.",
};

export function showScorecard(dialog: HTMLDialogElement, run: Run) {
  const won = run.outcome === "victory";
  const result = won ? "Victory" : "Defeat";
  dialog.querySelector("h2")!.textContent = result;
  dialog.querySelector("p")!.textContent = run.cause ? losses[run.cause] : "All seven rounds cleared.";

  const list = dialog.querySelector("dl")!;
  const metrics = [result];
  list.replaceChildren();
  function appendScore(label: string, value: string, display?: HTMLElement | null) {
    const name = document.createElement("dt");
    name.textContent = label;
    const score = document.createElement("dd");
    score.append(display ?? value);
    list.append(name, score);
    metrics.push(`${label}: ${value}`);
  }
  appendScore("Rounds cleared", `${won ? rounds : run.round - 1} / ${rounds}`);
  appendScore("Kills", String(run.kills));
  appendScore("Deflections", String(run.deflections));
  const labels = Object.entries(run.relics).map(([name, level]) => relicLabel(name, level));
  appendScore("Relics", labels.join(", ") || "No Relics", relicBadges(run));

  const share = dialog.querySelector<HTMLElement>("#share")!;
  share.replaceChildren();
  mountShareCard(share, { title: "Rift Blade", seed: run.seed, metrics, url: location.href });
  dialog.showModal();
}
