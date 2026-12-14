import "./style.css";
import { mountHud } from "../kit/hud";
import { mountShareCard } from "../kit/share";
import { createStepper } from "../kit/timestep";
import { createSupplyAudio } from "./audio";
import { createBattleEffects } from "./effects";
import { bindOrderInputs } from "./input";
import { createLaneRenderer } from "./renderer";
import {
  advanceMatch,
  canOrder,
  CAPTURE_GOAL,
  createMatch,
  formatShareMetrics,
  getIncome,
  getOrderCost,
  getRunSummary,
  MILL_CAP,
  order,
  ORDER_KINDS,
  SUPPLY_CAP,
  type Match,
  type MilepostFlag,
  type OrderKind,
} from "./simulation";

const masthead = document.querySelector<HTMLElement>(".masthead")!;
const supplyOut = document.querySelector<HTMLOutputElement>("#supply")!;
const supplyCapEl = document.querySelector<HTMLElement>("#supply-cap")!;
const supplyBar = document.querySelector<HTMLProgressElement>("#supply-bar")!;
const millsOut = document.querySelector<HTMLOutputElement>("#mills")!;
const incomeOut = document.querySelector<HTMLOutputElement>("#income")!;
const keepHpOut = document.querySelector<HTMLOutputElement>("#keep-hp")!;
const baseHpOut = document.querySelector<HTMLOutputElement>("#base-hp")!;
const hintEl = document.querySelector<HTMLElement>("#hint")!;
const stageEl = document.querySelector<HTMLElement>(".stage")!;
const canvas = document.querySelector<HTMLCanvasElement>("#lane")!;
const ordersEl = document.querySelector<HTMLElement>(".orders")!;

const resultDialog = document.querySelector<HTMLDialogElement>("#run-result")!;
const resultHeading = document.querySelector<HTMLElement>("#result-heading")!;
const resultDetail = document.querySelector<HTMLElement>("#result-detail")!;
const runTimeEl = document.querySelector<HTMLElement>("#run-time")!;
const runIncomeEl = document.querySelector<HTMLElement>("#run-income")!;
const runFlagsEl = document.querySelector<HTMLElement>("#run-flags")!;
const runCommanderEl = document.querySelector<HTMLElement>("#run-commander")!;
const runScoreEl = document.querySelector<HTMLElement>("#run-score")!;
const resultShareEl = document.querySelector<HTMLElement>("#result-share")!;
const resultActionsEl = document.querySelector<HTMLElement>("#result-actions")!;

const flagPips = Array.from(document.querySelectorAll<HTMLElement>("[data-flag]")).map(pip => ({
  pip,
  output: pip.querySelector<HTMLOutputElement>("output")!,
}));

const orderButtons = new Map<OrderKind, HTMLButtonElement>();
for (const kind of ORDER_KINDS) {
  const button = ordersEl.querySelector<HTMLButtonElement>(`[data-order="${kind}"]`);
  if (button) orderButtons.set(kind, button);
}

supplyCapEl.textContent = ` / ${SUPPLY_CAP}`;
supplyBar.max = SUPPLY_CAP;

const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const renderer = createLaneRenderer(canvas);
const effects = createBattleEffects();

let match: Match | null = null;
let lastFrame: number | null = null;
let hitstopTicks = 0;
let resultShown = false;
let hintDismissed = false;
const flashTimers = new Map<OrderKind, number>();

function dismissHint(): void {
  if (hintDismissed) return;
  hintDismissed = true;
  hintEl.hidden = true;
}

document.addEventListener("pointerdown", dismissHint, { once: true, capture: true });

function describeFlag(flag: MilepostFlag): string {
  const base = flag.owner === null ? "Neutral" : flag.owner === "player" ? "Player" : "Enemy";
  if (flag.fort) return `${base} · Fort`;
  if (flag.capture) {
    const pct = Math.floor((100 * flag.capture.progress) / CAPTURE_GOAL);
    return `${flag.capture.side === "player" ? "You" : "Foe"} ${pct}%`;
  }
  return base;
}

function showScorecard(finished: Match): void {
  const won = finished.result === "win";
  const summary = getRunSummary(finished);
  resultDialog.dataset.result = finished.result ?? "";
  resultHeading.textContent = won ? "Victory" : "Defeat";
  resultDetail.textContent = won ? "The Enemy Keep fell." : "The Player Base fell.";
  runTimeEl.textContent = `${summary.seconds.toFixed(1)} s`;
  runIncomeEl.textContent = `${summary.peakIncome}`;
  runFlagsEl.textContent = `${summary.flagsHeld} / ${finished.flags.length}`;
  runCommanderEl.textContent = summary.commanderTendency;
  runScoreEl.textContent = `${summary.score}`;

  resultShareEl.replaceChildren();
  mountShareCard(resultShareEl, {
    title: "Supply Line",
    seed: finished.seed,
    metrics: formatShareMetrics(finished),
    url: window.location.href,
  });

  if (!resultDialog.open) resultDialog.showModal();
}

function syncHud(): void {
  if (!match) return;
  const player = match.sides.player;
  const enemy = match.sides.enemy;

  supplyOut.value = String(Math.floor(player.supply));
  supplyBar.value = player.supply;
  millsOut.value = `${player.mills}/${MILL_CAP} Mills`;
  incomeOut.value = `+${getIncome(match, "player")}/sec`;

  keepHpOut.value = `${Math.ceil(enemy.hp)} HP`;
  baseHpOut.value = `${Math.ceil(player.hp)} HP`;

  for (let i = 0; i < match.flags.length && i < flagPips.length; i += 1) {
    const flag = match.flags[i];
    const entry = flagPips[i];
    entry.pip.dataset.owner = flag.owner ?? "neutral";
    entry.output.value = describeFlag(flag);
  }

  for (const [action, button] of orderButtons) {
    const cost = getOrderCost(match, "player", action);
    const costEl = button.querySelector<HTMLElement>(".cost")!;
    if (action === "Mill" && player.mills >= MILL_CAP) {
      costEl.textContent = "Max Mills";
    } else {
      costEl.textContent = `${cost} Supply`;
    }
    button.disabled = !canOrder(match, "player", action);
  }

  if (match.result && !resultShown) {
    resultShown = true;
    showScorecard(match);
  }
}

function flashHotkeyButton(action: OrderKind): void {
  const button = orderButtons.get(action);
  if (!button) return;
  const existing = flashTimers.get(action);
  if (existing !== undefined) window.clearTimeout(existing);
  button.classList.add("hotkey-flash");
  const id = window.setTimeout(() => {
    button.classList.remove("hotkey-flash");
    flashTimers.delete(action);
  }, 130);
  flashTimers.set(action, id);
}

const hud = mountHud(masthead, startRun);
const audio = createSupplyAudio(hud.playNotes);
hud.mountReplayControls(resultActionsEl);
resultDialog.addEventListener("cancel", event => event.preventDefault());

function dispatchPlayerOrder(action: OrderKind, viaKeyboard: boolean): void {
  if (!match || match.result) return;
  dismissHint();
  const next = order(match, "player", action);
  if (next === match) return;
  match = next;
  if (viaKeyboard) flashHotkeyButton(action);
  const now = lastFrame ?? performance.now();
  const { hitstopTicks: addedStop } = effects.ingest(match.events, now, reducedMotionQuery.matches);
  hitstopTicks = Math.max(hitstopTicks, addedStop);
  audio.playEvents(match.events, match.result, now);
  syncHud();
}

bindOrderInputs(
  ordersEl,
  orderButtons,
  () => resultDialog.open || !match || match.result !== null,
  dispatchPlayerOrder,
);

let step = createStepper(stepSimulation);

function stepSimulation(): void {
  if (!match || match.result) return;
  if (hitstopTicks > 0) {
    hitstopTicks -= 1;
    return;
  }
  match = advanceMatch(match);
  const now = lastFrame ?? performance.now();
  const { hitstopTicks: addedStop } = effects.ingest(match.events, now, reducedMotionQuery.matches);
  hitstopTicks = Math.max(hitstopTicks, addedStop);
  audio.playEvents(match.events, match.result, now);
}

function resizeCanvas(): void {
  const rect = stageEl.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    renderer.resize(rect.width, rect.height);
  }
}

function startRun(seed: string): void {
  if (resultDialog.open) resultDialog.close();
  resultShareEl.replaceChildren();
  resultShown = false;
  hitstopTicks = 0;
  lastFrame = null;
  effects.reset();
  audio.reset();
  match = createMatch(seed);
  step = createStepper(stepSimulation);
  resizeCanvas();
  syncHud();
}

const observer = new ResizeObserver(resizeCanvas);
observer.observe(stageEl);
document.addEventListener("visibilitychange", () => {
  lastFrame = null;
});

function frame(now: number): void {
  const elapsed = lastFrame === null ? 0 : (now - lastFrame) / 1000;
  lastFrame = now;
  if (match) {
    step(elapsed);
    syncHud();
    renderer.draw(match, effects, now, reducedMotionQuery.matches);
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
