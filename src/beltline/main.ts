import { isRemix } from "../kit/remix";
import { audioFeedbackPrompt } from "../kit/audio";
import { sizeCanvas } from "../kit/canvas";
import { mountScreen } from "../kit/dialogs";
import { mountHud, releasePointerFocus } from "../kit/hud";
import { hotkeyBadge, shouldIgnoreHotkey, shouldIgnoreKeyRepeat } from "../kit/keys";
import "../kit/keys.css";
import { mountShareCard } from "../kit/share";
import { nextTake } from "../kit/takes";
import { createStepper, maxFrameSeconds, stepsPerSecond } from "../kit/timestep";
import { mountLaptopNotice, touchOnly as isTouchOnly } from "../kit/touch";
import { markTutorialSeen, mountChecklist, tutorialSeen } from "../kit/tutorial";
import { mountVote } from "../kit/vote-controls";
import { humVolume, runsKey, samples, stemFor, takeOrder, takes, type Stem } from "./audio";
import "./beltline.css";
import { type Brush, type Camera, draw, drawIcon, drawItemIcon, fitGrid, itemDisplay, panBy, tileUnder, zoomAbout } from "./render";
import {
  boosted, type Building, type BuildingKind, buildingAt, congestion, createRun, createTutorialRun,
  currentContract, demolish, entries,
  generateMap, inBounds, isObstacle, type Item, onHub, overclock, paintBelt, place, type RecipeId, recipeIds, recipes,
  replaceBelt, rotate, rushOrders, type Run, setRecipe, step, ticksLeft, type Tile, turned, tutorialSeed, type Vector, veinAt,
} from "./sim";
import { formatClock, summarize } from "./summary";
import { expansionHint, firstRunSteps, practiceSteps, tutorialStep, tutorialText } from "./tutorial";

const buildingNames: Record<BuildingKind, string> = {
  extractor: "Extractor",
  belt: "Belt",
  splitter: "Splitter",
  processor: "Processor",
  beacon: "Overclock Beacon",
};
/** Palette order. A building's hotkey is its position here, counted from 1. */
const paletteKinds = Object.keys(buildingNames) as BuildingKind[];
const panKeys: Record<string, Vector> = {
  w: { x: 0, y: -1 }, arrowup: { x: 0, y: -1 },
  a: { x: -1, y: 0 }, arrowleft: { x: -1, y: 0 },
  s: { x: 0, y: 1 }, arrowdown: { x: 0, y: 1 },
  d: { x: 1, y: 0 }, arrowright: { x: 1, y: 0 },
};
/** Canvas pixels a second. */
const panSpeed = 700;
/** Canvas pixels kept clear above and below the grid for the HUD and the palette. */
const verticalPanelMargin = 80;
/** What a drag does, by the mouse button that started it: left, middle, right. */
const dragActions = ["build", "pan", "demolish"] as const;
/** The time left turns urgent when the Contract has this many seconds to go. */
const urgentSeconds = 30;
/** The stall alert sounds at most this often. */
const stallAlertGapMs = 6000;
/** How many times faster the simulation runs while the speed toggle is on. */
const fastSpeed = 2;

/** A phone or tablet with no mouse or trackpad cannot build a factory: Beltline is Laptop + Mouse. */
const touchOnly = isTouchOnly();
document.body.classList.toggle("touch-only", touchOnly);
if (touchOnly) mountLaptopNotice(document.body, { slug: "beltline", title: "Beltline" });

const canvas = document.querySelector<HTMLCanvasElement>(".grid")!;
const factoryTools = document.querySelector<HTMLElement>(".factory-tools")!;
const palette = document.querySelector<HTMLElement>(".palette")!;
const recipePanel = document.querySelector<HTMLElement>(".recipes")!;
const contractPanel = document.querySelector<HTMLElement>(".contract")!;
const contractTitle = document.querySelector<HTMLElement>(".contract-title")!;
const contractClock = document.querySelector<HTMLElement>(".contract-clock")!;
const timeLeft = document.querySelector<HTMLOutputElement>(".contract header output")!;
const progress = document.querySelector<HTMLOutputElement>(".quotas")!;
const inspector = document.querySelector<HTMLOutputElement>(".inspector")!;
const advice = document.querySelector<HTMLOutputElement>(".advice")!;
const hint = document.querySelector<HTMLOutputElement>(".hint")!;
const skipCoaching = document.querySelector<HTMLButtonElement>(".skip-coaching")!;
const tutorialOffer = document.querySelector<HTMLElement>(".tutorial-offer")!;
const startTutorial = document.querySelector<HTMLButtonElement>(".start-tutorial")!;
const declineTutorial = document.querySelector<HTMLButtonElement>(".decline-tutorial")!;
const leaveTutorial = document.querySelector<HTMLButtonElement>(".leave-tutorial")!;
const checklistPanel = document.querySelector<HTMLElement>(".checklist")!;
const firstRunTitle = document.querySelector<HTMLElement>(".first-run-title")!;
const checklistSteps = document.querySelector<HTMLElement>(".checklist-steps")!;
let checklist: ReturnType<typeof mountChecklist<Run>> | undefined;
/** Set once the Hub counts a delivery in a real Run or the player skips that coaching. */
const tutorialKey = "games:beltline-tutorial";
const storedTutorial = () => {
  try {
    return localStorage.getItem(tutorialKey) === "done";
  } catch {
    return false;
  }
};
let coachingDone = storedTutorial();
function finishFirstRunCoaching() {
  coachingDone = true;
  skipCoaching.hidden = true;
  try {
    localStorage.setItem(tutorialKey, "done");
  } catch {
    // Storage can be off; the tutorial then ends for this visit only.
  }
}
skipCoaching.addEventListener("click", finishFirstRunCoaching);
releasePointerFocus(skipCoaching);
/** How long the Hub's wasted-delivery notice stays up after the last waste. */
const wasteNoticeTicks = 4 * stepsPerSecond;
const ores: Item[] = ["iron-ore", "copper-ore", "coal"];
const legend = document.querySelector<HTMLUListElement>(".vein-key ul")!;
for (const ore of ores) {
  const { one, color } = itemDisplay[ore];
  const item = document.createElement("li");
  const swatch = document.createElement("span");
  swatch.setAttribute("aria-hidden", "true");
  swatch.style.backgroundColor = color;
  item.append(swatch, one);
  legend.append(item);
}
const speedToggle = document.querySelector<HTMLButtonElement>(".speed")!;
const result = document.querySelector("dialog")!;
const votes = result.querySelector<HTMLElement>(".votes")!;

let run: Run;
let context: CanvasRenderingContext2D;
/** Where the pointer is over the grid canvas, in viewport pixels. */
let pointer: { clientX: number; clientY: number } | null = null;
let resultShown = false;
const resultScreen = mountScreen(result, { isStillNeeded: () => run.status !== "running", returnFocus: canvas });
/** Whether the speed toggle is on. */
let fast = false;
const camera: Camera = { x: 0, y: 0, zoom: 1 };
const brush: Brush = { kind: "extractor", dir: "east", recipe: "iron-plate" };
const heldKeys = new Set<string>();
/** The drag in progress and where the pointer last was. */
let drag: { action: typeof dragActions[number]; tile: Tile; x: number; y: number } | null = null;
/** What the audio cues have heard of a Run that has only just begun, so each later change sounds once. */
const nothingHeard = () => ({ deliveryTick: 0, contractIndex: 0, stalled: 0, alertAt: -stallAlertGapMs });
let heard = nothingHeard();

let lastFit = { width: 0, height: 0, horizontal: 0 };

function fitFactory(reset = false) {
  if (touchOnly || !run) return;
  const { innerWidth: width, innerHeight: height } = window;
  const leftInset = contractPanel.getBoundingClientRect().right;
  const rightInset = width - factoryTools.getBoundingClientRect().left;
  const horizontal = Math.max(leftInset, rightInset) + 4;
  // Checklist and hint text can change the panels' heights without changing the fit.
  if (!reset && width === lastFit.width && height === lastFit.height && horizontal === lastFit.horizontal) return;
  fitGrid(camera, run, width, height, { horizontal, vertical: verticalPanelMargin });
  lastFit = { width, height, horizontal };
}

function resize() {
  context = sizeCanvas(canvas, window.innerWidth, window.innerHeight);
  fitFactory();
}

// The canvas fills the viewport, so viewport coordinates are canvas coordinates.
const tileAtPointer = ({ clientX, clientY }: { clientX: number; clientY: number }) => tileUnder(camera, clientX, clientY);

/** Marks the one button in a toolbar that matches the brush. */
function press(toolbar: HTMLElement, index: number) {
  [...toolbar.children].forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
}

function select(kind: BuildingKind) {
  brush.kind = kind;
  press(palette, paletteKinds.indexOf(kind));
}

function selectRecipe(recipe: RecipeId) {
  brush.recipe = recipe;
  press(recipePanel, recipeIds.indexOf(recipe));
}

paletteKinds.forEach((kind, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-keyshortcuts", String(i + 1));
  // The label names the button even where a narrow window hides its text.
  button.setAttribute("aria-label", buildingNames[kind]);
  button.innerHTML = `<canvas></canvas><span>${buildingNames[kind]}</span>${hotkeyBadge(String(i + 1))}`;
  drawIcon(sizeCanvas(button.querySelector("canvas")!, 28, 28), kind, 28);
  button.addEventListener("click", () => select(kind));
  palette.append(button);
});
releasePointerFocus(palette);
select(brush.kind);

/** A Recipe's inputs as a player reads them, such as "1 Iron Plate + 2 Copper Wire". */
function inputsOf(recipe: RecipeId) {
  return entries(recipes[recipe].inputs).map(([item, count]) => `${count} ${itemDisplay[item].one}`).join(" + ");
}

for (const recipe of recipeIds) {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", `${itemDisplay[recipe].one}: ${inputsOf(recipe)}`);
  button.innerHTML = `<canvas></canvas><strong>${itemDisplay[recipe].one}</strong><span>${inputsOf(recipe)}</span>`;
  drawItemIcon(sizeCanvas(button.querySelector("canvas")!, 22, 22), recipe, 22);
  // Picking a Recipe also picks the Processor, the one building it applies to.
  button.addEventListener("click", () => {
    selectRecipe(recipe);
    select("processor");
  });
  recipePanel.append(button);
}
releasePointerFocus(recipePanel);
selectRecipe(brush.recipe);

/**
 * The short cues: what changed in the factory, by ear. Placing, demolishing, a delivery and a stall play
 * Sampled Cues once loaded, and their synth tones until then or under ?audio=classic.
 */
const cues = {
  place: () => sampled.play("place", () => hud.playTone(520, 0.05, "triangle")),
  turn: () => hud.playTone(660, 0.04, "triangle"),
  demolish: () => sampled.play("demolish", () => hud.playTone(170, 0.07, "sawtooth")),
  delivery: () => sampled.play("delivery", () => hud.playTone(880, 0.09)),
  contractCleared() {
    hud.playTone(660, 0.3, "triangle");
    hud.playTone(990, 0.3, "triangle");
  },
  victory() {
    for (const frequency of [660, 880, 1320]) hud.playTone(frequency, 0.6, "triangle");
  },
  defeat: () => hud.playTone(98, 0.6, "sawtooth"),
  stall: () => sampled.play("stall", () => hud.playTone(233, 0.22, "square")),
};

/** The Run's soundtrack, and the Factory Hum under it while the Run is on. */
let music: { select(stem: Stem): void; stop(): void } | undefined;
let stopHum: (() => void) | undefined;
function quietFactory() {
  stopHum?.();
  stopHum = undefined;
}

/**
 * Places the brush's building, or refits a Processor already on the tile for the brush's Recipe. A Processor,
 * Splitter or Overclock Beacon placed on a Belt takes the Belt's place and faces the way it did, so it drops
 * into a line without breaking the flow.
 */
function build(tile: Tile) {
  if (place(run, brush.kind, tile, brush.dir, brush.recipe) || replaceBelt(run, brush.kind, tile, brush.recipe)) {
    checklist?.update(run);
    return cues.place();
  }
  const building = buildingAt(run, tile);
  if (brush.kind !== "processor" || building?.kind !== "processor" || building.recipe === brush.recipe) return;
  setRecipe(run, tile, brush.recipe);
  checklist?.update(run);
  cues.turn();
}

function demolishAt(tile: Tile) {
  if (!demolish(run, tile)) return;
  checklist?.update(run);
  cues.demolish();
}

canvas.addEventListener("pointerdown", event => {
  const action = dragActions[event.button];
  if (drag || !action) return;
  pointer = event;
  const tile = tileAtPointer(event);
  // Capture keeps the drag alive when the pointer crosses the HUD or leaves the window.
  canvas.setPointerCapture(event.pointerId);
  drag = { action, tile, x: event.clientX, y: event.clientY };
  if (action === "build") build(tile);
  else if (action === "demolish") demolishAt(tile);
});

canvas.addEventListener("pointermove", event => {
  pointer = event;
  if (!drag) return;
  const tile = tileAtPointer(event);
  if (drag.action === "pan") panBy(camera, drag.x - event.clientX, drag.y - event.clientY);
  else if (drag.action === "demolish") demolishAt(tile);
  // One cue for each stretch of the drag that laid a Belt, however many tiles it crossed.
  else if (brush.kind === "belt") {
    if (paintBelt(run, drag.tile, tile)) cues.place();
    checklist?.update(run);
  }
  drag = { action: drag.action, tile, x: event.clientX, y: event.clientY };
});

function endDrag() {
  drag = null;
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("pointerleave", () => { pointer = null; });
// Page-wide, not just the canvas: on Windows the menu fires on release, over the HUD or palette.
window.addEventListener("contextmenu", event => event.preventDefault());

canvas.addEventListener("wheel", event => {
  event.preventDefault();
  zoomAbout(camera, event.clientX, event.clientY, Math.exp(-event.deltaY * 0.0015));
}, { passive: false });

function setFast(next: boolean) {
  fast = next;
  speedToggle.setAttribute("aria-pressed", String(fast));
}
const toggleSpeed = () => setFast(!fast);
speedToggle.insertAdjacentHTML("beforeend", hotkeyBadge("Space"));
speedToggle.addEventListener("click", toggleSpeed);
// A click must not leave focus on the toggle, or the next Space would press it and toggle twice.
releasePointerFocus(speedToggle);

/** E moves the Processor under the pointer to its next Recipe, or the brush's Recipe when there is none. */
function cycleRecipe() {
  const tile = pointer && tileAtPointer(pointer);
  const building = tile && buildingAt(run, tile);
  const after = (recipe: RecipeId) => recipeIds[(recipeIds.indexOf(recipe) + 1) % recipeIds.length];
  if (tile && building?.kind === "processor") {
    setRecipe(run, tile, after(building.recipe));
    checklist?.update(run);
  } else selectRecipe(after(brush.recipe));
  cues.turn();
}

const cursorKeys = { wasd: true };
window.addEventListener("keydown", event => {
  if (shouldIgnoreHotkey(event)) return;
  const key = event.key.toLowerCase();
  if (key === " ") event.preventDefault();
  if (shouldIgnoreKeyRepeat(event, cursorKeys)) return;
  const picked = paletteKinds[Number(key) - 1];
  if (key in panKeys) {
    heldKeys.add(key);
  } else if (key === " ") {
    toggleSpeed();
  } else if (picked) {
    select(picked);
  } else if (key === "r") {
    // R turns the building under the pointer, or the next one to be placed when there is none.
    if (!pointer || !rotate(run, tileAtPointer(pointer))) brush.dir = turned(brush.dir, 1);
    else checklist?.update(run);
    cues.turn();
  } else if (key === "e") {
    cycleRecipe();
  }
});
window.addEventListener("keyup", event => heldKeys.delete(event.key.toLowerCase()));
window.addEventListener("blur", () => heldKeys.clear());
window.addEventListener("resize", resize);

function describeBuilding(building: Building, tile: Tile) {
  if (building.kind === "beacon") {
    const coal = `${building.fuel} of ${overclock.tank} Coal in its tank`;
    return `${buildingNames.beacon}, ${building.burning > 0 ? "lit" : "unlit"}, ${coal}`;
  }
  const name = building.kind === "processor"
    ? `${itemDisplay[building.recipe].one} ${buildingNames.processor}`
    : buildingNames[building.kind];
  const notes = [`${name} facing ${building.dir}`];
  if (boosted(run, tile)) notes.push("boosted");
  if (congestion(building) !== "clear") notes.push(congestion(building));
  return notes.join(", ");
}

function describe(tile: Tile) {
  if (onHub(run, tile)) return "Hub";
  if (isObstacle(run, tile)) return "Obstacle";
  const building = buildingAt(run, tile);
  const vein = veinAt(run, tile);
  const parts = [];
  if (building) parts.push(describeBuilding(building, tile));
  if (vein) parts.push(`${itemDisplay[vein.ore].one} Vein, ${vein.amount} left`);
  if (parts.length) return parts.join(" on ");
  return inBounds(run, tile) ? "Open ground" : "";
}

/** Writes a readout only when it changes, so an idle frame leaves the live regions alone. */
function show(output: HTMLOutputElement, text: string) {
  if (output.value !== text) output.value = text;
}

function showContract() {
  const contract = currentContract(run);
  const quotas = entries(contract.quotas).map(([item, quota]) => `${run.counted[item] ?? 0} / ${quota} ${itemDisplay[item].many}`);
  const title = run.tutorial ? `Tutorial · ${contract.title}` : contract.title;
  if (contractTitle.textContent !== title) contractTitle.textContent = title;
  show(progress, quotas.join(" · "));
  const seconds = Math.ceil(ticksLeft(run) / stepsPerSecond);
  if (!run.tutorial) show(timeLeft, formatClock(seconds));
  show(hint, hintText());
  const pending = checklist?.firstPendingIndex ?? -1;
  show(advice, run.tutorial
    ? `No deadline. ${practiceSteps[pending]?.hint ?? "Tutorial complete."}`
    : run.contractStart === null ? "Clock starts on first build." : expansionHint(run));
  contractPanel.classList.toggle("urgent", seconds <= urgentSeconds);
}

/** What the Hub just wasted, then the next first-Run coaching step. */
function hintText() {
  const notes = [];
  const last = run.lastDelivery;
  if (last?.wasted && run.tick - last.tick < wasteNoticeTicks) {
    const { quotas } = currentContract(run);
    const wanted = entries(quotas).map(([item]) => itemDisplay[item].many).join(" and ");
    const why = quotas[last.item]
      ? `this Contract has enough ${itemDisplay[last.item].many}`
      : ores.includes(last.item) ? "ore must pass through a Processor (4) on its Belt first" : `this Contract counts only ${wanted}`;
    notes.push(`The Hub wasted ${itemDisplay[last.item].one}: ${why}.`);
  }
  if (!run.tutorial && !coachingDone) {
    const next = tutorialStep(run);
    if (next === "done") finishFirstRunCoaching();
    else notes.push(tutorialText[next]);
  }
  return notes.join(" ");
}

function showResult() {
  const { headline, detail, metrics } = summarize(run);
  result.dataset.status = run.status;
  result.querySelector("h2")!.textContent = headline;
  result.querySelector(".detail")!.textContent = detail;
  const share = result.querySelector<HTMLElement>(".share")!;
  share.replaceChildren();
  mountShareCard(share, { won: run.status === "victory", title: "Beltline", seed: hud.currentSeed(), metrics, url: location.href });
  if (!votes.firstElementChild) mountVote(votes, { slug: "beltline", title: "Beltline", feedbackPrompt: audioFeedbackPrompt });
  resultShown = true;
  resultScreen.show();
}

/** Sounds each change in the Run since the last frame. */
function playCues(now: number) {
  if (run.lastCountedDeliveryTick !== heard.deliveryTick) {
    heard.deliveryTick = run.lastCountedDeliveryTick;
    cues.delivery();
  }
  if (run.contractIndex !== heard.contractIndex) {
    heard.contractIndex = run.contractIndex;
    cues.contractCleared();
  }
  const stalled = run.buildings.filter(building => building && congestion(building) === "stalled").length;
  if (stalled > heard.stalled && now - heard.alertAt >= stallAlertGapMs) {
    heard.alertAt = now;
    cues.stall();
  }
  heard.stalled = stalled;
}

let advance: ReturnType<typeof createStepper>;
let lastFrame = performance.now();

function frame(now: number) {
  const seconds = Math.min((now - lastFrame) / 1000, maxFrameSeconds);
  lastFrame = now;
  advance(seconds, fast ? fastSpeed : 1);
  for (const key of heldKeys) panBy(camera, panKeys[key].x * panSpeed * seconds, panKeys[key].y * panSpeed * seconds);
  const hover = pointer && tileAtPointer(pointer);
  draw(context, { run, camera, width: window.innerWidth, height: window.innerHeight, hover, brush });
  showContract();
  show(inspector, hover ? describe(hover) : "");
  playCues(now);
  if (run.status === "running") music?.select(stemFor(ticksLeft(run)));
  else if (!resultShown) {
    quietFactory();
    if (run.status === "victory") cues.victory();
    else cues.defeat();
    showResult();
  }
  requestAnimationFrame(frame);
}

function beginRun(next: Run) {
  if (run?.tutorial || next.tutorial) {
    brush.dir = "east";
    select("extractor");
    selectRecipe("iron-plate");
  }
  run = next;
  advance = createStepper(() => {
    step(run);
    checklist?.update(run);
  });
  resultShown = false;
  heard = nothingHeard();
  // Runs cycle through soundtracks; each opens on its calm stem over the Factory Hum. A touch-only
  // device sees the laptop notice instead of a factory, so it hears nothing.
  quietFactory();
  if (!touchOnly) {
    music = hud.playMusic(takes[nextTake(runsKey, undefined, takeOrder)], "calm");
    stopHum = sampled.loop("factory-hum", { volume: humVolume });
  }
  setFast(false);
  // The result dialog can open mid-drag and swallow the pointerup that would have ended it.
  drag = null;
  resultScreen.hide();
  fitFactory(true);
  checklistSteps.replaceChildren();
  checklistPanel.classList.remove("is-complete");
  const practice = run.tutorial !== null;
  tutorialOffer.hidden = touchOnly || practice;
  contractClock.hidden = practice;
  leaveTutorial.hidden = !practice;
  skipCoaching.hidden = touchOnly || practice || coachingDone;
  checklistPanel.hidden = touchOnly;
  firstRunTitle.hidden = practice;
  checklist = undefined;
  if (checklistPanel.hidden) return;
  if (practice) {
    leaveTutorial.textContent = "Leave Tutorial";
    checklist = mountChecklist(checklistSteps, practiceSteps, {
      done() {
        leaveTutorial.textContent = "Start a real Run";
        leaveTutorial.focus();
      },
    });
  } else {
    checklist = mountChecklist(checklistSteps, firstRunSteps, {
      done: () => checklistPanel.classList.add("is-complete"),
    });
  }
}

function startRealRun(seed: string) {
  beginRun(createRun(generateMap(seed), isRemix(seed) ? rushOrders : undefined));
}

resize();
const hud = mountHud(document.body, startRealRun);

function startPractice() {
  hud.setPractice({ seed: tutorialSeed, replay: startPractice });
  declineTutorial.hidden = true;
  beginRun(createTutorialRun());
  canvas.focus();
}

hud.mountReplayControls(result);
// A touch-only phone sees the laptop notice, so it downloads no Sampled Cues.
const sampled = hud.loadSamples(touchOnly ? ({} as typeof samples) : samples);
if (!touchOnly) {
  if (!tutorialSeen("beltline")) {
    declineTutorial.hidden = false;
    markTutorialSeen("beltline");
  }
  declineTutorial.addEventListener("click", event => {
    declineTutorial.hidden = true;
    (event.detail === 0 ? startTutorial : canvas).focus();
  });
  startTutorial.addEventListener("click", startPractice);
  leaveTutorial.addEventListener("click", () => {
    hud.setPractice();
    startRealRun(hud.currentSeed());
    canvas.focus();
  });
  canvas.tabIndex = -1;
  const panels = new ResizeObserver(() => fitFactory());
  panels.observe(contractPanel, { box: "border-box" });
  panels.observe(factoryTools, { box: "border-box" });
  // The HUD starts the first Run in a microtask, which lands before the first frame.
  requestAnimationFrame(frame);
}
