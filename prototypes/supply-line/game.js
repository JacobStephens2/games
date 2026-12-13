import { getSeed } from "../shared/seed.js";
import {
  advanceMatch, canOrder, CAPTURE_GOAL, createMatch, getIncome, getOrderCost, order, SUPPLY_CAP, TICK_MS,
} from "./simulation.js";

const seed = getSeed();
const MARKER_COLUMNS = 4;
const MARKER_GAP = 0.035;
let match = createMatch(seed);
let frameTime = null;
let elapsed = 0;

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

document.querySelector("#seed").textContent = seed;
document.querySelector("#supply-cap").textContent = ` / ${SUPPLY_CAP}`;
supplyBar.max = SUPPLY_CAP;

const mileposts = document.querySelector("#mileposts");
const milepostTemplate = document.querySelector("#milepost-template");
const flagMarkers = match.flags.map((flag, index) => {
  const marker = milepostTemplate.content.firstElementChild.cloneNode(true);
  const title = marker.querySelector("strong");
  title.id = `milepost-${index + 1}`;
  title.textContent = `Milepost Flag ${index + 1}`;
  marker.setAttribute("aria-labelledby", title.id);
  marker.style.bottom = `${flag.position * 100}%`;
  mileposts.append(marker);
  return marker;
});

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
  if (flag.capture) {
    const { side, progress } = flag.capture;
    const capturing = side === "player" ? "Player" : "Enemy";
    state += ` · ${capturing} ${Math.floor(100 * progress / CAPTURE_GOAL)}%`;
  }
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
      sideColumns.at(-1).count += 1;
    } else {
      const placement = { unit, column, count: 1 };
      sideColumns[column] = placement;
      placements.push(placement);
    }
  }
  return placements;
}

function updateUnits() {
  const active = new Set();
  for (const { unit, column, count } of placeUnitMarkers()) {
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
    const badge = marker.firstElementChild;
    badge.hidden = count === 1;
    badge.textContent = `×${count}`;
    marker.style.bottom = `${unit.position * 100}%`;
    marker.style.setProperty("--column", column);
    marker.style.setProperty("--health", `${100 * unit.hp / unit.maxHp}%`);
    active.add(unit.id);
  }
  for (const [id, marker] of unitMarkers) {
    if (!active.has(id)) {
      marker.remove();
      unitMarkers.delete(id);
    }
  }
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
    const won = match.result === "win";
    result.textContent = won ? "Victory" : "Defeat";
    resultDetail.textContent = won ? "The Enemy Keep fell." : "The Player Base fell.";
    gameOver.hidden = false;
    result.focus();
  }
}

for (const button of buttons) {
  button.addEventListener("click", () => {
    match = order(match, "player", button.dataset.order);
    render();
  });
}

document.querySelector("#replay").addEventListener("click", () => {
  match = createMatch(seed);
  for (const marker of unitMarkers.values()) marker.remove();
  unitMarkers.clear();
  elapsed = 0;
  frameTime = null;
  gameOver.hidden = true;
  render();
  buttons[0].focus();
  requestAnimationFrame(frame);
});

document.addEventListener("visibilitychange", () => { frameTime = null; });

function frame(time) {
  if (frameTime !== null) elapsed += Math.min(time - frameTime, TICK_MS * 5);
  frameTime = time;
  if (elapsed >= TICK_MS) {
    while (elapsed >= TICK_MS && !match.result) {
      match = advanceMatch(match);
      elapsed -= TICK_MS;
    }
    render();
  }
  if (!match.result) requestAnimationFrame(frame);
}

render();
requestAnimationFrame(frame);
