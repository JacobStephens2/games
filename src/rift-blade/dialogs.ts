import { mountShareCard } from "../kit/share";
import { rounds, type Relic, type Run } from "./simulation";

const relicDetails: Record<Relic, { description: string; color: string; path: string }> = {
  "Multi-Blade": {
    description: "Throw one extra blade in a fan.",
    color: "#f9a2ff",
    path: "M0 2h9v2h3v6h-2V6H7V4H0zM0 7h6v2h2v6H6v-4H4V9H0zM12 0h4v6h-2V2h-2z",
  },
  "Blink-to-Blade": {
    description: "Dash to your blade. Each stack widens the landing strike.",
    color: "#99f8d5",
    path: "M0 3h4v2h2v2h2v2H6v2H4v2H0l5-5zM12 0l1 6 3 2-3 2-1 6-1-6-3-2 3-2z",
  },
  "Frost Trail": {
    description: "Dash leaves a slowing trail until recharged. Stacks slow rivals further.",
    color: "#80eaff",
    path: "M7 0h2v3l3-2v2L9 6v1h2l3-3v3h2v2h-2v3l-3-3H9v1l3 3v2l-3-2v3H7v-3l-3 2v-2l3-3V9H5l-3 3V9H0V7h2V4l3 3h2V6L4 3V1l3 2z",
  },
  "Explosive Recall": {
    description: "Each blade explodes on first recall. Stacks widen the blast.",
    color: "#ffb080",
    path: "M8 0l2 5 5-3-3 5 4 2-5 1 3 5-6-3-3 4v-5l-5 2 4-5-4-3 6 1zM7 7v3h3V7z",
  },
  "Guard Shield": {
    description: "Block one extra rival blade each round.",
    color: "#ffe387",
    path: "M1 3h4V2h2V1h2v1h2v1h4v7h-2v2h-2v2H9v1H7v-1H5v-2H3v-2H1zM8 4v9l5-5V5z",
  },
  "Giant Blade": {
    description: "Widen the cutting edge of every blade you throw.",
    color: "#ff9ad5",
    path: "M0 1h11v2h3v3h2v10h-2v-3h-2v-3H9V8H6V6H3V4H0zM0 10h5v2H0zM3 14h4v2H3z",
  },
};

function relicLabel(name: string, level: number) {
  return level > 1 ? `${name} ×${level}` : name;
}

export function showDraft(dialog: HTMLDialogElement, run: Run, select: (relic: Relic) => void) {
  dialog.querySelector(".eyebrow")!.textContent = `Round ${run.round} cleared`;
  const choices = run.draft.map(relic => {
    const button = document.createElement("button");
    const { description, color, path } = relicDetails[relic];
    button.style.setProperty("--accent", color);
    button.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${path}"/></svg>`;
    const level = (run.relics[relic] ?? 0) + 1;
    const name = document.createElement("strong");
    name.textContent = relicLabel(relic, level);
    button.append(name, description);
    button.addEventListener("click", () => {
      dialog.close();
      select(relic);
    });
    return button;
  });
  dialog.querySelector("#choices")!.replaceChildren(...choices);
  dialog.showModal();
}

export function loadout(run: Run) {
  return Object.entries(run.relics).map(([name, level]) => relicLabel(name, level));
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

  const scores = {
    "Rounds cleared": `${won ? rounds : run.round - 1} / ${rounds}`,
    Kills: String(run.kills),
    Deflections: String(run.deflections),
    Relics: loadout(run).join(", ") || "No Relics",
  };
  const list = dialog.querySelector("dl")!;
  const metrics = [result];
  list.replaceChildren();
  for (const [label, value] of Object.entries(scores)) {
    const name = document.createElement("dt");
    name.textContent = label;
    const score = document.createElement("dd");
    score.textContent = value;
    list.append(name, score);
    metrics.push(`${label}: ${value}`);
  }
  const share = dialog.querySelector<HTMLElement>("#share")!;
  share.replaceChildren();
  mountShareCard(share, { title: "Rift Blade", seed: run.seed, metrics, url: location.href });
  dialog.showModal();
}
