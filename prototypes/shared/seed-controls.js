import { createRandomSeed, getSeed } from "./seed.js";

function runButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

export function mountSeedControls(container, startRun) {
  let seed = getSeed();
  const replay = runButton("Replay Same Seed", () => startRun(seed));
  const random = runButton("New Seed", () => {
    seed = createRandomSeed();
    const url = new URL(window.location.href);
    url.searchParams.set("seed", seed);
    window.history.replaceState(window.history.state, "", url);
    startRun(seed);
  });

  container.append(replay, random);
  startRun(seed);
}
