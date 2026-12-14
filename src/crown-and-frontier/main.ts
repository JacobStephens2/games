import "./style.css";
import { sizeCanvas } from "../kit/canvas";
import { mountHud } from "../kit/hud";
import { createStepper } from "../kit/timestep";
import { mountInput } from "./input";
import { computeViewport, createCamera, renderSkirmish, resetCamera, type ViewportTransform } from "./renderer";
import {
  BUILDING_STATS,
  type BuildableKind,
  findBuilding,
  formatCost,
  MAX_QUEUE_LENGTH,
  type SkirmishState,
  type UnitKind,
  UNIT_STATS,
} from "./rules";
import { createSkirmish, stepSkirmish } from "./simulation";

const canvas = document.getElementById("battlefield") as HTMLCanvasElement;
const shell = canvas.parentElement as HTMLElement;
const resultDialog = document.getElementById("run-result") as HTMLDialogElement;
const resultHeading = document.getElementById("result-heading") as HTMLElement;
const resultSummary = document.getElementById("result-summary") as HTMLElement;
const resultTime = document.getElementById("result-time") as HTMLElement;
const resultTrained = document.getElementById("result-trained") as HTMLElement;

const foodOut = document.getElementById("food-out") as HTMLOutputElement;
const goldOut = document.getElementById("gold-out") as HTMLOutputElement;
const unitsOut = document.getElementById("units-out") as HTMLOutputElement;
const playerKeepHpOut = document.getElementById("player-keep-hp") as HTMLOutputElement;
const rivalKeepHpOut = document.getElementById("rival-keep-hp") as HTMLOutputElement;
const clockOut = document.getElementById("clock-out") as HTMLOutputElement;
const selectionOut = document.getElementById("selection-out") as HTMLOutputElement;
const orderStatusOut = document.getElementById("order-status") as HTMLOutputElement;
const attackMoveBtn = document.getElementById("btn-attack-move") as HTMLButtonElement;
const moveBtn = document.getElementById("btn-move") as HTMLButtonElement;

const buildButtons = new Map<BuildableKind, { button: HTMLButtonElement; status: HTMLElement }>();
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-build]")) {
  const rawKind = button.dataset.build;
  if (rawKind !== "barracks" && rawKind !== "rangeStable") continue;
  const kind: BuildableKind = rawKind;
  const status = button.querySelector<HTMLElement>("[data-build-status]")!;
  buildButtons.set(kind, { button, status });
}

const queueButtons = new Map<UnitKind, { button: HTMLButtonElement; badge: HTMLElement; cost: HTMLElement }>();
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-queue]")) {
  const rawKind = button.dataset.queue;
  if (rawKind === undefined || !(rawKind in UNIT_STATS)) continue;
  const kind = rawKind as UnitKind;
  const badge = button.querySelector<HTMLElement>("[data-queue-badge]")!;
  const cost = button.querySelector<HTMLElement>("[data-queue-cost]")!;
  queueButtons.set(kind, { button, badge, cost });
}

const groupButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-group]")).map(button => ({
  index: Number(button.dataset.group),
  button,
  count: button.querySelector<HTMLElement>("[data-group-count]")!,
}));

let state: SkirmishState | null = null;
let ctx: CanvasRenderingContext2D | null = null;
const camera = createCamera();
let viewport: ViewportTransform = computeViewport(1200, 720, camera);
let resultShown = false;

function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function resize(): void {
  const rect = shell.getBoundingClientRect();
  const width = Math.max(320, Math.round(rect.width));
  const height = Math.max(240, Math.round(rect.height));
  ctx = sizeCanvas(canvas, width, height);
  viewport = computeViewport(width, height, camera);
}

const input = mountInput(
  canvas,
  () => state,
  () => {
    viewport = computeViewport(viewport.width, viewport.height, camera);
    return viewport;
  },
  camera,
  syncHud,
);

function blurOnPointerClick(event: MouseEvent, button: HTMLButtonElement) {
  if (event.detail > 0) button.blur();
}

for (const [kind, { button }] of buildButtons) {
  button.addEventListener("click", event => {
    blurOnPointerClick(event, button);
    input.triggerBuild(kind);
  });
}

for (const [kind, { button }] of queueButtons) {
  button.addEventListener("click", event => {
    blurOnPointerClick(event, button);
    input.triggerQueue(kind);
  });
}

attackMoveBtn.addEventListener("click", event => {
  blurOnPointerClick(event, attackMoveBtn);
  input.setCursorMode(input.overlay.cursorMode === "attackMove" ? "normal" : "attackMove");
});

moveBtn.addEventListener("click", event => {
  blurOnPointerClick(event, moveBtn);
  input.setCursorMode(input.overlay.cursorMode === "move" ? "normal" : "move");
});

for (const { index, button } of groupButtons) {
  button.addEventListener("click", event => {
    blurOnPointerClick(event, button);
    if (event.shiftKey) input.assignGroup(index);
    else input.recallGroup(index);
  });
}

function syncHud(): void {
  if (!state) return;
  const playerRes = state.sides.player.resources;
  foodOut.value = String(Math.floor(playerRes.food));
  goldOut.value = String(Math.floor(playerRes.gold));

  const playerUnits = state.units.filter(u => u.side === "player");
  unitsOut.value = String(playerUnits.length);

  const playerKeep = findBuilding(state.buildings, "player", "keep");
  const rivalKeep = findBuilding(state.buildings, "rival", "keep");
  playerKeepHpOut.value = String(Math.ceil(playerKeep?.hp ?? 0));
  rivalKeepHpOut.value = String(Math.ceil(rivalKeep?.hp ?? 0));
  clockOut.value = formatClock(state.elapsed);

  const selectedCount = input.overlay.selectedUnitIds.size;
  selectionOut.value = `${selectedCount} selected`;
  orderStatusOut.value = input.getStatusMessage();

  attackMoveBtn.setAttribute("aria-pressed", String(input.overlay.cursorMode === "attackMove"));
  moveBtn.setAttribute("aria-pressed", String(input.overlay.cursorMode === "move"));

  for (const [kind, { button, status }] of buildButtons) {
    const building = findBuilding(state.buildings, "player", kind);
    const stats = BUILDING_STATS[kind];
    const costText = formatCost(stats.cost);
    if (building?.status === "built") {
      status.textContent = "Standing";
      button.disabled = true;
    } else if (building?.status === "building") {
      status.textContent = `${Math.round(building.buildProgress * 100)}%`;
      button.disabled = true;
    } else {
      status.textContent = costText;
      button.disabled = state.result !== null
        || playerRes.food < stats.cost.food
        || playerRes.gold < stats.cost.gold;
    }
  }

  for (const [kind, { button, badge, cost }] of queueButtons) {
    const stats = UNIT_STATS[kind];
    cost.textContent = formatCost(stats.cost);
    const building = findBuilding(state.buildings, "player", stats.trainedAt);
    const countInQueue = building?.queue.filter(item => item.kind === kind).length ?? 0;
    badge.textContent = countInQueue > 0 ? String(countInQueue) : "";
    const ready = building?.status === "built" && building.queue.length < MAX_QUEUE_LENGTH;
    button.disabled = state.result !== null
      || !ready
      || playerRes.food < stats.cost.food
      || playerRes.gold < stats.cost.gold;
  }

  for (const { index, count } of groupButtons) {
    count.textContent = String(input.overlay.controlGroups[index].size);
  }

  if (state.result && !resultShown) {
    resultShown = true;
    resultDialog.dataset.outcome = state.result;
    resultHeading.textContent = state.result === "victory" ? "Victory" : state.result === "draw" ? "Draw" : "Defeat";
    resultSummary.textContent = state.result === "victory"
      ? "The rival Keep has been razed."
      : state.result === "draw"
        ? "Both Keeps have fallen."
        : "Your Keep has fallen.";
    resultTime.textContent = formatClock(state.elapsed);
    resultTrained.textContent = String(state.sides.player.unitsTrained);
    if (!resultDialog.open) resultDialog.showModal();
  }
}

function startRun(seed: string): void {
  if (resultDialog.open) resultDialog.close();
  resultShown = false;
  state = createSkirmish(seed);
  input.resetForNewRun();
  resize();
  resetCamera(camera, viewport.width, viewport.height);
  syncHud();
}

const hud = mountHud(document.body, startRun);
hud.mountReplayControls(resultDialog);

const observer = new ResizeObserver(resize);
observer.observe(shell);
resize();

const step = createStepper(dt => {
  if (!state) return;
  stepSkirmish(state, dt);
  input.pruneDeadUnits();
});

let lastFrame: number | null = null;
let lastHudSync = 0;

function frame(now: number): void {
  const elapsed = lastFrame === null ? 0 : (now - lastFrame) / 1000;
  lastFrame = now;
  step(elapsed);

  if (state && (now - lastHudSync >= 100 || state.result)) {
    lastHudSync = now;
    syncHud();
  }

  if (ctx && state) {
    viewport = computeViewport(viewport.width, viewport.height, camera);
    renderSkirmish(ctx, state, viewport, input.overlay);
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
