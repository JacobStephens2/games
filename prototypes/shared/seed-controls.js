import { getSeed } from "./seed.js";

function runButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

export function mountSeedControls(container, startRun, { replayLabel = "Replay Same Seed" } = {}) {
  let seed = getSeed();
  const replay = runButton(replayLabel, () => startRun(seed));
  const random = runButton("New Seed", () => {
    const parts = Array.from(crypto.getRandomValues(new Uint32Array(2)));
    seed = parts.map((part) => part.toString(16).padStart(8, "0")).join("");
    const url = new URL(window.location.href);
    url.searchParams.set("seed", seed);
    window.history.replaceState(window.history.state, "", url);
    startRun(seed);
  });

  container.append(replay, random);
  startRun(seed);
}
