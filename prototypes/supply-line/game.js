import { mountAudio } from "../shared/audio.js";
import { mountSeedControls } from "../shared/seed-controls.js";
import { formatWhatsAppResult } from "../shared/share.js";
import { mountBattleFeedback } from "./feedback.js";
import {
  advanceMatch, canOrder, CAPTURE_GOAL, createMatch, getIncome, getOrderCost, getRunSummary, order, SUPPLY_CAP, TICK_MS,
} from "./simulation.js";

const MARKER_COLUMNS = 4;
const MARKER_GAP = 0.035;
let match;
let flagMarkers;
let frameTime = null;
let elapsed = 0;
let frameRequest;

const supply = document.querySelector("#supply");
const supplyBar = document.querySelector("#supply-bar");
const income = document.querySelector("#income");
const base = document.querySelector(".base");
const keep = document.querySelector(".keep");
const units = document.querySelector("#units");
const unitMarkers = new Map();
const buttons = [...document.querySelectorAll("[data-order]")];
const gameOver = document.querySelector(".game-over");
const result = document.querySelector("#result");
const resultDetail = document.querySelector("#result-detail");
const share = document.querySelector("#share");
const hint = document.querySelector("#hint");
const feedback = mountBattleFeedback(document.querySelector(".track"), mountAudio(document.querySelector("#audio-controls")));

function renderSeed() {
  const daily = !new URL(window.location.href).searchParams.has("seed");
  document.querySelector("#seed-mode").textContent = daily ? "Daily" : "Seed";
  document.querySelector("#seed").textContent = match.seed;
}

function dismissHint() {
  hint.hidden = true;
}

document.addEventListener("pointerdown", dismissHint, { once: true, capture: true });
document.addEventListener("click", dismissHint, { once: true, capture: true });
document.querySelector("#supply-cap").textContent = ` / ${SUPPLY_CAP}`;
supplyBar.max = SUPPLY_CAP;

const mileposts = document.querySelector("#mileposts");
const milepostTemplate = document.querySelector("#milepost-template");
function mountFlagMarkers(flags) {
  const markers = flags.map((flag, index) => {
    const marker = milepostTemplate.content.firstElementChild.cloneNode(true);
    const title = marker.querySelector("strong");
    title.id = `milepost-${index + 1}`;
    title.textContent = `Milepost Flag ${index + 1}`;
    marker.setAttribute("aria-labelledby", title.id);
    marker.style.bottom = `${flag.position * 100}%`;
    return marker;
  });
  mileposts.replaceChildren(...markers);
  return markers;
}

function updateStronghold(element, side) {
  const health = element.querySelector("progress");
  health.max = side.maxHp;
  health.value = side.hp;
  element.querySelector(".health").textContent = `${side.hp} HP`;
  element.querySelector(".fort-label").hidden = !side.fort;
}

function updateFlag(element, flag) {
  element.dataset.owner = flag.owner ?? "neutral";
  let state = flag.owner === null ? "Neutral" : flag.owner === "player" ? "Player held" : "Enemy held";
  const ring = element.querySelector(".capture-ring");
  const wasCapturing = ring.classList.contains("capturing");
  if (flag.capture) {
    const { side, progress } = flag.capture;
    const capturing = side === "player" ? "Player" : "Enemy";
    state += ` · ${capturing} ${Math.floor(100 * progress / CAPTURE_GOAL)}%`;
    ring.classList.toggle("progressing", wasCapturing && ring.dataset.side === side);
    ring.dataset.side = side;
    ring.style.setProperty("--capture-angle", `${360 * progress / CAPTURE_GOAL}deg`);
  } else if (wasCapturing && ring.dataset.side === flag.owner) {
    ring.style.setProperty("--capture-angle", "360deg");
  }
  ring.classList.toggle("capturing", Boolean(flag.capture));
  element.querySelector(".flag-state").textContent = state;
  element.querySelector(".fort-label").hidden = !flag.fort;
}

function placeUnitMarkers() {
  const columns = {
    player: Array(MARKER_COLUMNS).fill(null),
    enemy: Array(MARKER_COLUMNS).fill(null),
  };
  const placements = [];
  for (const unit of match.units.toSorted((a, b) => a.position - b.position)) {
    const sideColumns = columns[unit.side];
    const column = sideColumns.findIndex((entry) => !entry || unit.position - entry.unit.position >= MARKER_GAP);
    if (column === -1) {
      const stack = sideColumns.at(-1);
      stack.count += 1;
      stack.hp += unit.hp;
      stack.maxHp += unit.maxHp;
    } else {
      const placement = { unit, column, count: 1, hp: unit.hp, maxHp: unit.maxHp };
      sideColumns[column] = placement;
      placements.push(placement);
    }
  }
  return placements;
}

function updateUnits() {
  const active = new Set();
  for (const { unit, column, count, hp, maxHp } of placeUnitMarkers()) {
    let marker = unitMarkers.get(unit.id);
    if (!marker) {
      marker = document.createElement("span");
      marker.className = `unit ${unit.type.toLowerCase()}`;
      marker.dataset.side = unit.side;
      marker.setAttribute("role", "img");
      const badge = document.createElement("span");
      badge.className = "unit-count";
      badge.setAttribute("aria-hidden", "true");
      marker.append(badge);
      unitMarkers.set(unit.id, marker);
      units.append(marker);
    }
    const team = unit.side === "player" ? "Player" : "Enemy";
    marker.setAttribute("aria-label", count > 1 ? `${count} ${team} units` : `${team} ${unit.type}`);
    marker.setAttribute("aria-description", `${hp} of ${maxHp} ${count > 1 ? "combined HP" : "HP"}`);
    const badge = marker.firstElementChild;
    badge.hidden = count === 1;
    badge.textContent = `×${count}`;
    marker.style.bottom = `${unit.position * 100}%`;
    marker.style.setProperty("--column", column);
    marker.style.setProperty("--health", `${100 * hp / maxHp}%`);
    active.add(unit.id);
  }
  for (const [id, marker] of unitMarkers) {
    if (!active.has(id)) {
      marker.remove();
      unitMarkers.delete(id);
    }
  }
}

function showResult() {
  const won = match.result === "win";
  result.textContent = won ? "Victory" : "Defeat";
  resultDetail.textContent = won ? "The Enemy Keep fell." : "The Player Base fell.";

  const { seconds, peakIncome, flagsHeld, score } = getRunSummary(match);
  const rows = [
    ["run-time", `${seconds.toFixed(1)} s`],
    ["run-income", peakIncome],
    ["run-flags", flagsHeld],
    ["run-score", score],
  ];
  const scores = rows.map(([id, value]) => {
    const metric = document.getElementById(id);
    metric.textContent = value;
    return `${metric.previousElementSibling.textContent}: ${value}`;
  });
  const message = formatWhatsAppResult({
    title: `Supply Line — ${result.textContent}`,
    seed: match.seed,
    scores,
    url: new URL(window.location.pathname, window.location.origin),
  });
  const whatsApp = new URL("https://wa.me/");
  whatsApp.searchParams.set("text", message);
  share.href = whatsApp.href;
  gameOver.hidden = false;
  result.focus();
}

function render() {
  const player = match.sides.player;
  supply.textContent = Math.floor(player.supply);
  supplyBar.value = player.supply;
  income.textContent = `+${getIncome(match, "player")}/sec`;
  updateStronghold(base, player);
  updateStronghold(keep, match.sides.enemy);
  match.flags.forEach((flag, index) => updateFlag(flagMarkers[index], flag));
  updateUnits();

  for (const button of buttons) {
    const action = button.dataset.order;
    const cost = getOrderCost(match, "player", action);
    button.querySelector(".cost").textContent = `${cost} Supply`;
    button.disabled = !canOrder(match, "player", action);
  }

  if (match.result && gameOver.hidden) {
    showResult();
  }
}

for (const button of buttons) {
  button.addEventListener("click", () => {
    const next = order(match, "player", button.dataset.order);
    if (next === match) return;
    match = next;
    render();
    feedback.play(match.events, unitMarkers);
  });
}

function startRun(seed) {
  const resultHadFocus = gameOver.contains(document.activeElement);
  cancelAnimationFrame(frameRequest);
  match = createMatch(seed);
  flagMarkers = mountFlagMarkers(match.flags);
  for (const marker of unitMarkers.values()) marker.remove();
  unitMarkers.clear();
  feedback.reset();
  elapsed = 0;
  frameTime = null;
  gameOver.hidden = true;
  renderSeed();
  render();
  if (resultHadFocus) buttons[0].focus();
  frameRequest = requestAnimationFrame(frame);
}

document.addEventListener("visibilitychange", () => { frameTime = null; });

function frame(time) {
  if (frameTime !== null) elapsed += Math.min(time - frameTime, TICK_MS * 5);
  frameTime = time;
  if (elapsed >= TICK_MS) {
    const events = [];
    while (elapsed >= TICK_MS && !match.result) {
      match = advanceMatch(match);
      events.push(...match.events);
      elapsed -= TICK_MS;
    }
    render();
    feedback.play(events, unitMarkers, match.result);
  }
  if (!match.result) frameRequest = requestAnimationFrame(frame);
}

const game = document.querySelector(".game");
game.style.setProperty("--tick-duration", `${TICK_MS}ms`);
mountSeedControls(game, startRun);
