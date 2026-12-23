import { isRemix, remixPrefix, remixes } from "./remix";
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

interface PracticeRun {
  seed: string;
  replay: () => void;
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
  let playerSeed = getSeed();
  let practice: PracticeRun | undefined;
  seedOutput.value = playerSeed;
  let showRemixRules: ((show: boolean) => void) | undefined;
  const remix = remixes[location.pathname.split("/")[1]];
  if (isRemix(playerSeed) && remix) {
    const rules = document.createElement("div");
    rules.popover = "auto";
    rules.className = "remix-rules";
    rules.textContent = remix.rule;
    const title = document.createElement("strong");
    title.textContent = remix.name;
    rules.prepend(title);
    const original = document.createElement("a");
    original.href = location.pathname;
    original.textContent = "Play original";
    rules.append(original);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "remix-help";
    button.textContent = "Remix ?";
    button.setAttribute("aria-label", "Remix rules");
    button.popoverTargetElement = rules;
    rules.addEventListener("beforetoggle", () => {
      rules.style.top = Math.min(hud.getBoundingClientRect().bottom + 8, innerHeight / 2) + "px";
    });
    const label = hud.querySelector("label")!;
    label.replaceWith(button);
    rules.insertBefore(label, original);
    document.body.append(rules);
    showRemixRules = show => {
      if (show) {
        label.replaceWith(button);
        rules.insertBefore(label, original);
      } else {
        if (rules.matches(":popover-open")) rules.hidePopover();
        button.replaceWith(label);
      }
    };
  }
  container.append(hud);
  const audio = mountAudio(hud);
  releasePointerFocus(hud);

  /** Show and replay a fixed practice Seed while keeping the player's Seed in the URL. */
  function setPractice(next?: PracticeRun) {
    if (Boolean(next) !== Boolean(practice)) showRemixRules?.(!next);
    practice = next;
    seedOutput.value = practice?.seed ?? playerSeed;
  }

  function restart(seed: string) {
    const url = new URL(location.href);
    url.searchParams.set("seed", seed);
    history.replaceState(history.state, "", url);
    playerSeed = seed;
    setPractice();
    startRun(seed);
  }

  function mountReplayControls(target: HTMLElement) {
    const actions = document.createElement("div");
    actions.className = "run-actions";
    actions.innerHTML = `
      <button type="button" class="replay">Replay</button>
      <button type="button" class="new-seed">New Seed</button>`;
    actions.querySelector(".replay")!.addEventListener("click", () => {
      if (practice) practice.replay();
      else restart(playerSeed);
    });
    actions.querySelector(".new-seed")!.addEventListener("click", () => {
      restart((isRemix(playerSeed) ? remixPrefix : "") + freshSeed());
    });
    releasePointerFocus(actions);
    target.append(actions);
  }

  mountReplayControls(hud);
  // Start the first Run after mountHud returns, so startRun can use the returned controls.
  queueMicrotask(() => startRun(playerSeed));
  return { ...audio, mountReplayControls, setPractice, currentSeed: () => seedOutput.value };
}
