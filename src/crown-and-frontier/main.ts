import "./style.css";
import { audioFeedbackPrompt } from "../kit/audio";
import { sizeCanvas } from "../kit/canvas";
import { mountScreen } from "../kit/dialogs";
import { mountHud, releasePointerFocus } from "../kit/hud";
import { mountShareCard } from "../kit/share";
import { nextTake } from "../kit/takes";
import { createStepper } from "../kit/timestep";
import { mountLaptopNotice, touchOnly } from "../kit/touch";
import { mountVote } from "../kit/vote-controls";
import { createAudioCues } from "./audio";
import { computeViewport, createCamera, resetCamera, type ViewportTransform } from "./camera";
import { mountInput } from "./input";
import { renderSkirmish } from "./renderer";
import {
  AI_TENDENCY_LABELS,
  BUILDING_STATS,
  type BuildableKind,
  canAfford,
  countClockShrines,
  findBuilding,
  formatCost,
  MAX_QUEUE_LENGTH,
  type SacredShrine,
  shrineDisplayState,
  SHRINE_VICTORY_REQUIRED,
  SHRINE_VICTORY_SECONDS,
  type ShrineLabel,
  type SkirmishState,
  type UnitKind,
  UNIT_STATS,
  VICTORY_REASON_LABELS,
} from "./rules";
import { applyCommand, createSkirmish, stepSkirmish } from "./simulation";
import { isClash, samples, stemFor, takes, type Stem } from "./soundtrack";

const appShell = document.querySelector<HTMLElement>(".app-shell")!;

function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

type ShrineOwnerAttr = "contested" | "player" | "rival" | "capturing-player" | "capturing-rival" | "neutral";

function shrineOwnerStatus(shrine: SacredShrine): { text: string; ownerAttr: ShrineOwnerAttr } {
  const display = shrineDisplayState(shrine);
  if (display.kind === "contested") return { text: "Contested", ownerAttr: "contested" };
  if (display.kind === "owned") {
    return display.side === "player"
      ? { text: "Yours", ownerAttr: "player" }
      : { text: "Rival", ownerAttr: "rival" };
  }
  if (display.kind === "capturing") {
    const pct = Math.round(Math.abs(shrine.captureProgress) * 100);
    if (pct >= 5) {
      return { text: `${pct}%`, ownerAttr: `capturing-${display.side}` };
    }
  }
  return { text: "Neutral", ownerAttr: "neutral" };
}

function resultSummaryText(state: SkirmishState): string {
  if (state.victoryReason === "surrender") {
    const playerKeep = findBuilding(state.buildings, "player", "keep");
    const rivalKeep = findBuilding(state.buildings, "rival", "keep");
    return `You surrendered at ${formatClock(state.elapsed)}. Your Keep stood at ${Math.ceil(playerKeep?.hp ?? 0)} HP; `
      + `the rival's at ${Math.ceil(rivalKeep?.hp ?? 0)} HP.`;
  }
  if (state.victoryReason === "sacredShrines") {
    return state.result === "victory"
      ? "You held at least 2 Sacred Shrines for 90 cumulative seconds."
      : "The rival held at least 2 Sacred Shrines for 90 cumulative seconds.";
  }
  if (state.result === "victory") return "The rival Keep has been razed.";
  if (state.result === "draw") return "Both Keeps have fallen.";
  return "Your Keep has fallen.";
}

if (touchOnly()) {
  appShell.hidden = true;
  mountLaptopNotice(document.body, { slug: "crown-and-frontier", title: "Crown & Frontier" });
} else {
  const canvas = document.getElementById("battlefield") as HTMLCanvasElement;
  const shell = canvas.parentElement as HTMLElement;
  const resultDialog = document.getElementById("run-result") as HTMLDialogElement;
  const resultHeading = document.getElementById("result-heading") as HTMLElement;
  const resultSummary = document.getElementById("result-summary") as HTMLElement;
  const resultVictoryType = document.getElementById("result-victory-type") as HTMLElement;
  const resultTime = document.getElementById("result-time") as HTMLElement;
  const resultTendency = document.getElementById("result-tendency") as HTMLElement;
  const resultTrained = document.getElementById("result-trained") as HTMLElement;
  const resultShare = document.getElementById("result-share") as HTMLElement;

  const foodOut = document.getElementById("food-out") as HTMLOutputElement;
  const goldOut = document.getElementById("gold-out") as HTMLOutputElement;
  const unitsOut = document.getElementById("units-out") as HTMLOutputElement;
  const playerKeepHpOut = document.getElementById("player-keep-hp") as HTMLOutputElement;
  const rivalKeepHpOut = document.getElementById("rival-keep-hp") as HTMLOutputElement;
  const clockOut = document.getElementById("clock-out") as HTMLOutputElement;
  const playerShrinePill = document.getElementById("player-shrine-pill") as HTMLElement;
  const rivalShrinePill = document.getElementById("rival-shrine-pill") as HTMLElement;
  const playerShrineClockOut = document.getElementById("player-shrine-clock") as HTMLOutputElement;
  const rivalShrineClockOut = document.getElementById("rival-shrine-clock") as HTMLOutputElement;
  const selectionOut = document.getElementById("selection-out") as HTMLOutputElement;
  const orderStatusOut = document.getElementById("order-status") as HTMLOutputElement;
  const attackMoveBtn = document.getElementById("btn-attack-move") as HTMLButtonElement;
  const moveBtn = document.getElementById("btn-move") as HTMLButtonElement;
  const resetRally = document.querySelector<HTMLButtonElement>("#reset-rally")!;
  const pauseBtn = document.querySelector<HTMLButtonElement>("#btn-pause")!;
  const planning = document.getElementById("planning")!;
  const routeCount = document.querySelector<HTMLOutputElement>("#route-count")!;
  const surrenderBtn = document.getElementById("btn-surrender") as HTMLButtonElement;

  const shrinePips = new Map<ShrineLabel, { pill: HTMLElement; output: HTMLOutputElement }>();
  for (const pill of document.querySelectorAll<HTMLElement>("[data-shrine]")) {
    const label = pill.dataset.shrine as ShrineLabel | undefined;
    const output = pill.querySelector<HTMLOutputElement>("[data-shrine-state]");
    if (label && output) shrinePips.set(label, { pill, output });
  }

  const buildButtons = new Map<BuildableKind, { button: HTMLButtonElement; status: HTMLElement }>();
  for (const button of document.querySelectorAll<HTMLButtonElement>("[data-build]")) {
    const rawKind = button.dataset.build;
    if (rawKind !== "barracks" && rawKind !== "range" && rawKind !== "stable") continue;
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
    const stats = UNIT_STATS[kind];
    button.title = `Train ${stats.label} at the ${BUILDING_STATS[stats.trainedAt].label}`;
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
  const resultScreen = mountScreen(resultDialog, { isStillNeeded: () => !!state?.result, returnFocus: canvas });
  let lastFrame: number | null = null;
  let lastHudSync = -Infinity;

  const resize = (): void => {
    const rect = shell.getBoundingClientRect();
    const width = Math.max(320, Math.round(rect.width));
    const height = Math.max(240, Math.round(rect.height));
    ctx = sizeCanvas(canvas, width, height);
    viewport = computeViewport(width, height, camera);
  };

  let audioCues: ReturnType<typeof createAudioCues> | null = null;

  const syncHud = (): void => {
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

    const goalClock = formatClock(SHRINE_VICTORY_SECONDS);
    playerShrineClockOut.value = `${formatClock(state.sides.player.shrineHoldSeconds)} / ${goalClock}`;
    rivalShrineClockOut.value = `${formatClock(state.sides.rival.shrineHoldSeconds)} / ${goalClock}`;
    playerShrinePill.dataset.active = String(
      countClockShrines(state.shrines, "player") >= SHRINE_VICTORY_REQUIRED,
    );
    rivalShrinePill.dataset.active = String(
      countClockShrines(state.shrines, "rival") >= SHRINE_VICTORY_REQUIRED,
    );

    for (const shrine of state.shrines) {
      const entry = shrinePips.get(shrine.label);
      if (!entry) continue;
      const status = shrineOwnerStatus(shrine);
      entry.pill.dataset.owner = status.ownerAttr;
      entry.output.value = status.text;
    }


    const selectedCount = input.overlay.selectedUnitIds.size;
    const remaining = playerUnits.reduce((count, unit) => input.overlay.selectedUnitIds.has(unit.id)
      ? Math.max(count, unit.queuedOrders.length + Number(unit.order.type !== "idle")) : count, 0);
    routeCount.hidden = remaining === 0;
    routeCount.value = remaining === 1 ? "1 order" : `${remaining} orders`;
    const selected = input.overlay.selectedBuilding;
    selectionOut.value = selected ? BUILDING_STATS[selected.kind].label : `${selectedCount} selected`;
    resetRally.hidden = !selected;
    attackMoveBtn.disabled = moveBtn.disabled = !!selected;
    orderStatusOut.value = input.getStatusMessage();

    attackMoveBtn.setAttribute("aria-pressed", String(input.getCursorMode() === "attackMove"));
    moveBtn.setAttribute("aria-pressed", String(input.getCursorMode() === "move"));

    for (const [kind, { button, status }] of buildButtons) {
      const building = findBuilding(state.buildings, "player", kind);
      const stats = BUILDING_STATS[kind];
      const costText = formatCost(stats.cost);
      if (building && building.status !== "footprint") {
        status.textContent = building.status === "built" ? "Standing" : `${Math.round(building.buildProgress * 100)}%`;
        button.title = `Select ${stats.label} to set its rally point`;
        button.setAttribute("aria-pressed", String(building === selected));
        button.disabled = state.result !== null;
      } else {
        button.removeAttribute("aria-pressed");
        button.title = `Build ${stats.label}`;
        status.textContent = costText;
        button.disabled = state.result !== null || !canAfford(playerRes, stats.cost);
      }
    }

    for (const [kind, { button, badge, cost }] of queueButtons) {
      const stats = UNIT_STATS[kind];
      cost.textContent = formatCost(stats.cost);
      const building = findBuilding(state.buildings, "player", stats.trainedAt);
      const countInQueue = building?.queue.filter(item => item.kind === kind).length ?? 0;
      badge.textContent = countInQueue > 0 ? String(countInQueue) : "";
      const ready = building?.status === "built" && building.queue.length < MAX_QUEUE_LENGTH;
      button.disabled = state.result !== null || !ready || !canAfford(playerRes, stats.cost);
    }

    for (const { index, count } of groupButtons) {
      count.textContent = String(input.overlay.controlGroups[index].size);
    }

    pauseBtn.disabled = state.result !== null;
    surrenderBtn.disabled = state.result !== null;
    if (state.result && paused) setPaused(false);
    if (state.result) disarmSurrender();

    if (state.result && !resultShown) {
      resultShown = true;
      const outcome = state.result === "victory" ? "Victory" : state.result === "draw" ? "Draw" : "Defeat";
      const heading = state.victoryReason === "surrender" ? "Surrendered" : outcome;
      const victoryTypeLabel = state.victoryReason ? VICTORY_REASON_LABELS[state.victoryReason] : "Keep Raze";
      const durationText = formatClock(state.elapsed);
      const tendencyLabel = AI_TENDENCY_LABELS[state.ai.tendency];

      resultDialog.dataset.outcome = state.result;
      resultHeading.textContent = heading;
      resultSummary.textContent = resultSummaryText(state);
      resultVictoryType.textContent = victoryTypeLabel;
      resultTime.textContent = durationText;
      resultTendency.textContent = tendencyLabel;
      resultTrained.textContent = String(state.sides.player.unitsTrained);

      resultShare.replaceChildren();
      mountShareCard(resultShare, {
        won: state.result === "victory",
        score: Math.floor(state.elapsed),
        title: "Crown & Frontier",
        seed: state.seed,
        metrics: [
          `Outcome: ${outcome} (${victoryTypeLabel})`,
          `Duration: ${durationText}`,
          `AI Tendency: ${tendencyLabel}`,
          `Units Trained: ${state.sides.player.unitsTrained}`,
        ],
        url: window.location.href,
      });

      resultScreen.show();
    }
  };

  const opening = document.getElementById("opening")!;
  let started = false;
  let paused = false;

  function setPaused(value: boolean) {
    paused = value;
    lastFrame = null;
    disarmSurrender();
    pauseBtn.dataset.paused = String(paused);
    pauseBtn.textContent = paused ? "Resume" : "Pause";
    planning.hidden = !paused;
    opening.hidden = started || paused;
  }

  pauseBtn.addEventListener("click", event => {
    if (state && !state.result) setPaused(!paused);
    if (event.detail > 0) pauseBtn.blur();
  });
  const input = mountInput(
    canvas,
    () => state,
    () => {
      viewport = computeViewport(viewport.width, viewport.height, camera);
      return viewport;
    },
    camera,
    syncHud,
    kind => {
      if (kind !== "error" && kind !== "rally" && !started) {
        started = true;
        opening.hidden = true;
      }
      audioCues?.playOrder(kind);
    },
  );

  // Surrender takes two presses: the first arms the button for a few seconds, the second concedes.
  const SURRENDER_CONFIRM_MS = 4000;
  let surrenderTimer: number | undefined;

  function disarmSurrender(): void {
    window.clearTimeout(surrenderTimer);
    surrenderTimer = undefined;
    if (surrenderBtn.dataset.armed !== "true") return;
    surrenderBtn.dataset.armed = "false";
    surrenderBtn.textContent = "Surrender";
    surrenderBtn.removeAttribute("aria-label");
  }

  function pressSurrender(): void {
    if (!state || state.result) return;
    if (surrenderBtn.dataset.armed !== "true") {
      surrenderBtn.dataset.armed = "true";
      // A short label keeps the armed button clear of the Run controls overlay at 1280px.
      surrenderBtn.textContent = "Confirm?";
      surrenderBtn.setAttribute("aria-label", "Confirm surrender?");
      surrenderTimer = window.setTimeout(disarmSurrender, SURRENDER_CONFIRM_MS);
      return;
    }
    disarmSurrender();
    if (applyCommand(state, { type: "surrender", side: "player" })) {
      audioCues?.playEvents(state.events, performance.now());
      music?.select(stemFor(state, lastClash));
      syncHud();
    }
  }

  surrenderBtn.addEventListener("click", event => {
    pressSurrender();
    // A mouse click hands focus back to the battlefield so Space or Enter cannot confirm by accident.
    if (event.detail > 0) surrenderBtn.blur();
  });

  window.addEventListener("keydown", event => {
    if (event.metaKey || event.ctrlKey || event.altKey || !state || state.result) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (event.code === "KeyP" || event.code === "Space") {
      if (event.code === "Space" && event.target instanceof Element && event.target.closest("button, a")) return;
      event.preventDefault();
      if (!event.repeat) setPaused(!paused);
    } else if (event.code === "KeyS" && event.shiftKey) {
      event.preventDefault();
      pressSurrender();
    } else if (event.code === "Escape") {
      disarmSurrender();
    }
  });

  const commandBar = document.querySelector<HTMLElement>(".command-bar")!;
  releasePointerFocus(commandBar);

  for (const [kind, { button }] of buildButtons) {
    button.addEventListener("click", () => {
      input.triggerBuild(kind);
    });
  }

  for (const [kind, { button }] of queueButtons) {
    button.addEventListener("click", () => {
      input.triggerQueue(kind);
    });
  }

  resetRally.addEventListener("click", input.resetRally);

  attackMoveBtn.addEventListener("click", () => {
    input.setCursorMode(input.getCursorMode() === "attackMove" ? "normal" : "attackMove");
  });

  moveBtn.addEventListener("click", () => {
    input.setCursorMode(input.getCursorMode() === "move" ? "normal" : "move");
  });

  for (const { index, button } of groupButtons) {
    button.addEventListener("click", event => {
      if (event.shiftKey) input.assignGroup(index);
      else input.recallGroup(index);
    });
  }

  const stepTick = (dt: number): void => {
    if (!state) return;
    stepSkirmish(state, dt);
    if (state.events.length > 0) {
      audioCues?.playEvents(state.events, performance.now());
      if (state.events.some(isClash)) lastClash = state.elapsed;
    }
    music?.select(stemFor(state, lastClash));
    input.pruneDeadUnits();
  };

  let step = createStepper(stepTick);
  let music: { select(stem: Stem): void } | undefined;
  let lastClash = -Infinity;

  const startRun = (seed: string): void => {
    resultScreen.hide();
    resultShare.replaceChildren();
    resultShown = false;
    disarmSurrender();
    lastFrame = null;
    lastHudSync = -Infinity;
    audioCues?.reset();
    lastClash = -Infinity;
    // Runs alternate between two soundtracks; each opens on its Muster Stem.
    music = hud.playMusic(takes[nextTake("games:crown-and-frontier-runs")], "calm");
    started = false;
    setPaused(false);
    state = createSkirmish(seed);
    step = createStepper(stepTick);
    input.resetForNewRun();
    resize();
    resetCamera(camera, viewport.width, viewport.height);
    syncHud();
  };

  const hud = mountHud(document.body, startRun);
  audioCues = createAudioCues(hud.playTone, hud.loadSamples(samples));
  hud.mountReplayControls(resultDialog);
  mountVote(document.getElementById("result-vote")!, { slug: "crown-and-frontier", title: "Crown & Frontier", feedbackPrompt: audioFeedbackPrompt });

  const observer = new ResizeObserver(resize);
  observer.observe(shell);
  resize();

  const frame = (now: number): void => {
    const elapsed = lastFrame === null ? 0 : (now - lastFrame) / 1000;
    lastFrame = now;
    if (started && !paused) step(elapsed);

    if (state && (now - lastHudSync >= 100 || state.result)) {
      lastHudSync = now;
      syncHud();
    }

    if (ctx && state) {
      viewport = computeViewport(viewport.width, viewport.height, camera);
      renderSkirmish(ctx, state, viewport, input.overlay);
    }
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}
