import { mountAudio } from "./audio";
import { freshSeed, getSeed } from "./seed";
import "./hud.css";

// A control clicked with a mouse or finger must not keep focus, or the Genre Slice's next
// Space or Enter press would activate it again. Keyboard activation (detail 0) keeps focus.
export function releasePointerFocus(controls: HTMLElement) {
  controls.addEventListener("click", event => {
    const active = document.activeElement;
    if (event.detail > 0 && active instanceof HTMLElement && controls.contains(active)) active.blur();
  });
}

export function mountHud(container: HTMLElement, startRun: (seed: string) => void) {
  const hud = document.createElement("div");
  hud.className = "run-hud";
  hud.setAttribute("role", "group");
  hud.setAttribute("aria-label", "Run controls");
  hud.innerHTML = `
    <a href="/" aria-label="Back to Catalog">← <span>Catalog</span></a>
    <label>Seed <output></output></label>`;
  const seedOutput = hud.querySelector("output")!;
  seedOutput.value = getSeed();
  container.append(hud);
  const audio = mountAudio(hud);
  releasePointerFocus(hud);

  function restart(seed: string) {
    const url = new URL(location.href);
    url.searchParams.set("seed", seed);
    history.replaceState(history.state, "", url);
    seedOutput.value = seed;
    startRun(seed);
  }

  function mountReplayControls(target: HTMLElement) {
    const actions = document.createElement("div");
    actions.className = "run-actions";
    actions.innerHTML = `
      <button type="button" class="replay">Replay</button>
      <button type="button" class="new-seed">New Seed</button>`;
    actions.querySelector(".replay")!.addEventListener("click", () => restart(seedOutput.value));
    actions.querySelector(".new-seed")!.addEventListener("click", () => restart(freshSeed()));
    releasePointerFocus(actions);
    target.append(actions);
  }

  mountReplayControls(hud);
  // Start the first Run after mountHud returns, so startRun can use the returned controls.
  queueMicrotask(() => startRun(seedOutput.value));
  return { ...audio, mountReplayControls, currentSeed: () => seedOutput.value };
}
