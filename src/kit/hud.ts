import { mountAudio } from "./audio";
import { freshSeed, getSeed } from "./seed";
import "./hud.css";

export function mountHud(container: HTMLElement, startRun: (seed: string) => void) {
  const hud = document.createElement("div");
  hud.className = "run-hud";
  hud.setAttribute("role", "group");
  hud.setAttribute("aria-label", "Run controls");
  hud.innerHTML = `
    <a href="/" aria-label="Back to Catalog">← <span>Catalog</span></a>
    <label>Seed <output></output></label>`;
  const seed = hud.querySelector("output")!;
  seed.value = getSeed();
  container.append(hud);
  const audio = mountAudio(hud);

  function restart(value: string) {
    const url = new URL(location.href);
    url.searchParams.set("seed", value);
    history.replaceState(history.state, "", url);
    seed.value = value;
    startRun(value);
  }

  function mountReplayControls(target: HTMLElement) {
    const actions = document.createElement("div");
    actions.className = "run-actions";
    actions.innerHTML = `
      <button type="button" class="replay">Replay</button>
      <button type="button" class="new-seed">New Seed</button>`;
    actions.querySelector(".replay")!.addEventListener("click", () => restart(seed.value));
    actions.querySelector(".new-seed")!.addEventListener("click", () => restart(freshSeed()));
    target.append(actions);
  }

  mountReplayControls(hud);
  startRun(seed.value);
  return { ...audio, mountReplayControls };
}
