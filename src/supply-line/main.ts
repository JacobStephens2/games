import "./style.css";
import { audioFeedbackPrompt } from "../kit/audio";
import { mountScreen } from "../kit/dialogs";
import { mountHud } from "../kit/hud";
import { mountShareCard } from "../kit/share";
import { createStepper } from "../kit/timestep";
import { mountVote } from "../kit/vote-controls";
import { createSupplyAudio } from "./audio";
import { nextTake, sampleVolume, samples, stemFor, takes, type Stem } from "./soundtrack";
import { createBattleEffects } from "./effects";
import { bindOrderInputs } from "./input";
import { createLaneRenderer } from "./renderer";
import {
  advanceRun,
  canOrder,
  createRun,
  formatFlagStatus,
  formatShareMetrics,
  getIncome,
  getOrderCost,
  getRunSummary,
  MILL_CAP,
  order,
  ORDER_KINDS,
  SUPPLY_CAP,
  type OrderKind,
  type Run,
  type RunResult,
  type SimEvent,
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

let run: Run | null = null;
let lastFrame: number | null = null;
let hitstopTicks = 0;
let resultShown = false;
const resultScreen = mountScreen(resultDialog, { isStillNeeded: () => !!run?.result, returnFocus: canvas });
let hintDismissed = false;
const flashTimers = new Map<OrderKind, number>();

function dismissHint(): void {
  if (hintDismissed) return;
  hintDismissed = true;
  hintEl.hidden = true;
}

document.addEventListener("pointerdown", dismissHint, { once: true, capture: true });

function showScorecard(finished: Run): void {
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

  resultScreen.show();
}

function syncHud(): void {
  if (!run) return;
  const player = run.sides.player;
  const enemy = run.sides.enemy;

  supplyOut.value = String(Math.floor(player.supply));
  supplyBar.value = player.supply;
  millsOut.value = `${player.mills}/${MILL_CAP} Mills`;
  incomeOut.value = `+${getIncome(run, "player")}/sec`;

  keepHpOut.value = `${Math.ceil(enemy.hp)} HP`;
  baseHpOut.value = `${Math.ceil(player.hp)} HP`;

  for (let i = 0; i < run.flags.length && i < flagPips.length; i += 1) {
    const flag = run.flags[i];
    const entry = flagPips[i];
    entry.pip.dataset.owner = flag.owner ?? "neutral";
    entry.output.value = formatFlagStatus(flag, { includeFort: true });
  }

  for (const [action, button] of orderButtons) {
    const cost = getOrderCost(run, "player", action);
    const costEl = button.querySelector<HTMLElement>(".cost")!;
    if (action === "Mill" && player.mills >= MILL_CAP) {
      costEl.textContent = "Max Mills";
    } else {
      costEl.textContent = `${cost} Supply`;
    }
    button.disabled = !canOrder(run, "player", action);
  }

  if (run.result && !resultShown) {
    resultShown = true;
    showScorecard(run);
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
const sampled = hud.loadSamples(samples);
const audio = createSupplyAudio(hud.playNotes, (name, notes) => sampled.play(name, notes, { volume: sampleVolume[name] }));
/** This Run's soundtrack: one of two takes, alternated Run by Run. */
let music: { select(stem: Stem): void } | undefined;
hud.mountReplayControls(resultActionsEl);
mountVote(document.querySelector<HTMLElement>("#result-vote")!, {
  slug: "supply-line", title: "Supply Line", feedbackPrompt: audioFeedbackPrompt,
});

function presentEvents(events: readonly SimEvent[], result: RunResult | null): void {
  const now = lastFrame ?? performance.now();
  const { hitstopTicks: addedStop } = effects.ingest(events, now, reducedMotionQuery.matches);
  hitstopTicks = Math.max(hitstopTicks, addedStop);
  audio.playEvents(events, result, now);
  if (run) music?.select(stemFor(run));
}

function dispatchPlayerOrder(action: OrderKind, viaKeyboard: boolean): void {
  if (!run || run.result) return;
  dismissHint();
  const next = order(run, "player", action);
  if (next === run) return;
  run = next;
  if (viaKeyboard) flashHotkeyButton(action);
  presentEvents(run.events, run.result);
  syncHud();
}

bindOrderInputs(
  ordersEl,
  orderButtons,
  () => resultDialog.open || !run || run.result !== null,
  dispatchPlayerOrder,
);

let step = createStepper(stepSimulation);

function stepSimulation(): void {
  if (!run || run.result) return;
  if (hitstopTicks > 0) {
    hitstopTicks -= 1;
    return;
  }
  run = advanceRun(run);
  presentEvents(run.events, run.result);
}

function resizeCanvas(): void {
  const rect = stageEl.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    renderer.resize(rect.width, rect.height);
  }
}

function startRun(seed: string): void {
  resultScreen.hide();
  resultShareEl.replaceChildren();
  resultShown = false;
  hitstopTicks = 0;
  lastFrame = null;
  effects.reset();
  audio.reset();
  run = createRun(seed);
  music = hud.playMusic(takes[nextTake()], "calm");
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
  if (run) {
    step(elapsed);
    syncHud();
    renderer.draw(run, effects, now, reducedMotionQuery.matches);
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
