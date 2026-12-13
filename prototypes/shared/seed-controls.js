import { getSeed } from "./seed.js";

function runButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

export function mountSeedControls(container, startRun, { replayLabel = "Replay Same Seed", daily = false } = {}) {
  let seed = getSeed();

  function selectSeed(value) {
    const url = new URL(window.location.href);
    if (value === null) url.searchParams.delete("seed");
    else url.searchParams.set("seed", value);
    window.history.replaceState(window.history.state, "", url);
    seed = getSeed(url);
    startRun(seed);
  }

  const actions = {
    replay: () => startRun(seed),
    new: () => {
      const parts = Array.from(crypto.getRandomValues(new Uint32Array(2)));
      selectSeed(parts.map((part) => part.toString(16).padStart(8, "0")).join(""));
    },
    daily: () => selectSeed(null),
  };
  const controls = container.querySelectorAll("button[data-seed-action]");
  if (controls.length > 0) {
    for (const control of controls) {
      const action = control.dataset.seedAction;
      if (Object.hasOwn(actions, action)) control.addEventListener("click", actions[action]);
    }
  } else {
    container.append(runButton(replayLabel, actions.replay), runButton("New Seed", actions.new));
    if (daily) container.append(runButton("Daily Seed", actions.daily));
  }
  startRun(seed);
}
