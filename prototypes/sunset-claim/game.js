import { mountAudio } from "../shared/audio.js";
import { mountSeedControls } from "../shared/seed-controls.js";
import { copyWhatsAppResult, formatWhatsAppResult } from "../shared/share.js";
import {
  act, BOARD_SIZE, BUILD_COSTS, CAMPFIRE_HEALTH, DAYLIGHT, endDay, RUN_DAYS, startRun, tickNight, tileAction,
} from "./simulation.js";

const pieces = {
  Campfire: ["🔥", "campfire"],
  Forest: ["🌲", "forest"],
  Quarry: ["◆", "quarry"],
  "Relic Shrine": ["✦", "shrine"],
  Meadow: ["·", "meadow"],
  Wall: ["▥", "wall"],
  Watchtower: ["♜", "watchtower"],
  Fog: ["", "fog"],
};
const raidArrows = { North: "↓", East: "←", South: "↑", West: "→" };
const nightDurationMs = 5000;
const tones = {
  Explore: [530, 750],
  Forest: [260, 375],
  Quarry: [245, 190],
  "Relic Shrine": [660, 880, 1100],
  Build: [330, 495],
  TowerFire: [800, 390],
  WallHit: [160],
  WallBreak: [220, 125],
  CampfireHit: [145, 85],
  Night: [390, 260, 195],
  Day: [392, 523, 659],
  Victory: [523, 659, 784, 1047],
  Defeat: [330, 247, 165],
};

const game = document.querySelector(".game");
const island = document.querySelector("#island");
const shore = document.querySelector("#shore");
const phase = document.querySelector("#phase");
const daylight = document.querySelector("#daylight");
const campfire = document.querySelector("#campfire");
const resourceReadouts = {
  Wood: document.querySelector("#wood"),
  Stone: document.querySelector("#stone"),
  Relics: document.querySelector("#relics"),
};
const raidDirection = document.querySelector("#raid-direction");
const raidWarning = document.querySelector("#raid-warning");
const report = document.querySelector("#report");
const firstHint = report.textContent;
const actions = document.querySelector("#tools");
const endDayButton = document.querySelector("#end-day");
const tools = actions.querySelectorAll("button");
const seedReadout = document.querySelector("#seed");
const resultPanel = document.querySelector("#result");
const resultRelics = document.querySelector("#result-relics");
const resultDays = document.querySelector("#result-days");
const resultScore = document.querySelector("#result-score");
const shareButton = document.querySelector("#share");
const shareStatus = document.querySelector("#share-status");
const shareFallback = document.querySelector("#share-fallback");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const audio = mountAudio(document.querySelector("#audio-controls"));

let run;
let mode;
let nightTimer;
let showHint = true;

const squares = Array.from({ length: BOARD_SIZE ** 2 }, (_, index) => {
  const button = document.createElement("button");
  button.type = "button";
  const symbol = document.createElement("span");
  const marker = document.createElement("span");
  symbol.className = "symbol";
  marker.className = "raiders";
  symbol.setAttribute("aria-hidden", "true");
  marker.setAttribute("aria-hidden", "true");
  button.append(symbol, marker);
  button.addEventListener("click", () => playTile(index));
  const row = Math.floor(index / BOARD_SIZE) + 1;
  const column = index % BOARD_SIZE + 1;
  return { button, symbol, marker, coordinates: `row ${row}, column ${column}` };
});
island.style.setProperty("--board-size", BOARD_SIZE);
island.append(...squares.map(({ button }) => button));

for (const tool of tools) {
  const choice = tool.dataset.mode;
  if (choice !== "Gather") {
    const cost = Object.entries(BUILD_COSTS[choice]).map(([resource, amount]) => `${amount} ${resource}`);
    tool.querySelector("small").textContent = cost.join(" · ");
  }
  tool.addEventListener("click", () => {
    mode = choice;
    render();
  });
}

function canBuild(choice) {
  return run.tiles.some((_, index) => tileAction(run, index, choice) === "Build");
}

function renderTile(tile, index, raiders) {
  const { button, symbol, marker, coordinates } = squares[index];
  const piece = tile.revealed ? tile.building?.kind ?? tile.terrain : "Fog";
  const [glyph, style] = pieces[piece];
  const action = tileAction(run, index, mode);
  const extinguished = piece === "Campfire" && run.campfireHealth === 0;
  let description = extinguished ? "Extinguished Campfire" : piece;
  if (action === "Explore") description = "Explore fog";
  if (action === "Harvest") description = `Harvest ${piece}`;
  if (action === "Build") description = `Build ${mode}`;
  const raiderDescription = raiders ? `, ${raiders} ${raiders === 1 ? "raider" : "raiders"}` : "";
  const label = `${description} at ${coordinates}${raiderDescription}`;

  button.className = `tile ${style}`;
  button.tabIndex = action ? 0 : -1;
  button.setAttribute("aria-disabled", String(!action));
  button.setAttribute("aria-label", label);
  button.title = label;
  symbol.textContent = extinguished ? "✕" : glyph;
  marker.textContent = raiders ? `⚔${raiders}` : "";
  marker.hidden = raiders === 0;
}

function render() {
  const isDay = run.phase === "Day";
  game.dataset.phase = run.phase;
  phase.textContent = run.result ? run.phase : `${run.phase} ${run.day} / ${RUN_DAYS}`;
  daylight.textContent = `${run.daylight} / ${DAYLIGHT}`;
  campfire.textContent = `${run.campfireHealth} / ${CAMPFIRE_HEALTH}`;
  for (const [resource, output] of Object.entries(resourceReadouts)) {
    output.textContent = run.resources[resource];
  }

  const edges = run.raids.map(({ edge }) => edge);
  shore.dataset.edges = edges.join(" ");
  raidDirection.textContent = edges.map((edge) => raidArrows[edge]).join(" ");
  raidWarning.textContent = `Raid from the ${edges.join(" · ")}`;
  renderReport();
  actions.hidden = Boolean(run.result);
  endDayButton.hidden = Boolean(run.result);
  endDayButton.disabled = !isDay;
  for (const tool of tools) {
    tool.disabled = !isDay || (tool.dataset.mode !== "Gather" && !canBuild(tool.dataset.mode));
    tool.setAttribute("aria-pressed", String(tool.dataset.mode === mode));
  }
  const raidersByTile = new Map();
  for (const { position, raiders } of run.raids) {
    if (position !== null) raidersByTile.set(position, (raidersByTile.get(position) ?? 0) + raiders);
  }
  run.tiles.forEach((tile, index) => renderTile(tile, index, raidersByTile.get(index) ?? 0));

  seedReadout.textContent = `Seed: ${run.seed}`;
  resultPanel.hidden = !run.result;
  if (run.result) {
    resultRelics.textContent = run.result.relics;
    resultDays.textContent = `${run.result.daysSurvived} / ${RUN_DAYS}`;
    resultScore.textContent = run.result.score;
  }
}

function renderReport() {
  const message = showHint ? firstHint : run.message;
  if (report.textContent !== message) report.textContent = message;
}

function offset(from, to) {
  const source = squares[from].button.getBoundingClientRect();
  const target = squares[to].button.getBoundingClientRect();
  return `translate(${target.x - source.x}px, ${target.y - source.y}px)`;
}

function animateMarch(previousRaids) {
  if (reducedMotion.matches) return;
  const animated = new Set();
  for (const [index, { position, raiders }] of run.raids.entries()) {
    const previous = previousRaids[index].position;
    if (!raiders || previous === position || animated.has(position)) continue;
    const arrival = previous === null ? "scale(0.4)" : offset(position, previous);
    squares[position].marker.animate(
      [{ transform: arrival }, { transform: "none" }],
      { duration: 320, easing: "ease-out" },
    );
    animated.add(position);
  }
}

function animateTowerFire(tower, position) {
  const button = squares[tower].button;
  button.classList.add("firing");
  if (reducedMotion.matches) return;
  const shot = document.createElement("span");
  shot.className = "shot";
  shot.setAttribute("aria-hidden", "true");
  button.append(shot);
  const flight = shot.animate(
    [{ transform: "none" }, { transform: offset(tower, position) }],
    { duration: 240, easing: "ease-in" },
  );
  flight.onfinish = () => shot.remove();
}

function playSound(sound) {
  void audio.playNotes(tones[sound].map((frequency) => ({ frequency, seconds: 0.09 })));
}

function showCombat(previousRaids) {
  animateMarch(previousRaids);
  for (const { kind, position, tower } of run.events) {
    if (kind === "TowerFire") animateTowerFire(tower, position);
    if (kind === "WallHit") squares[position].button.classList.add("wall-hit");
    if (kind === "WallBreak") squares[position].button.classList.add("wall-break");
    if (kind === "CampfireHit") squares[position].button.classList.add("campfire-hit");
  }
  for (const sound of new Set(run.events.map(({ kind }) => kind))) playSound(sound);
}

function playNight() {
  // Plan the deterministic beats first so short and long battles fit the same five seconds.
  const frames = [];
  for (let frame = tickNight(run); ; frame = tickNight(frame)) {
    frames.push(frame);
    if (frame.phase !== "Night") break;
  }
  const interval = nightDurationMs / frames.length;
  playSound("Night");

  function advance() {
    const previous = run;
    run = frames.shift();
    if (run.phase === "Day") mode = "Gather";
    render();
    if (run.phase === "Night") {
      showCombat(previous.raids);
      nightTimer = setTimeout(advance, interval);
    } else {
      playSound(run.phase);
    }
  }
  nightTimer = setTimeout(advance, interval);
}

function playTile(index) {
  const action = tileAction(run, index, mode);
  if (!action) return;
  playSound(action === "Harvest" ? run.tiles[index].terrain : action);
  run = act(run, index, mode);
  if (run.phase === "Day" && mode !== "Gather" && !canBuild(mode)) mode = "Gather";
  render();
  if (run.phase === "Night") playNight();
}

function dismissHint() {
  showHint = false;
  renderReport();
}

document.addEventListener("click", dismissHint, { capture: true, once: true });
document.addEventListener("touchend", dismissHint, { capture: true, once: true, passive: true });

endDayButton.addEventListener("click", () => {
  if (run.phase !== "Day") return;
  run = endDay(run);
  render();
  playNight();
});

shareButton.addEventListener("click", () => {
  if (!run.result) return;
  const { relics, daysSurvived, score } = run.result;
  const result = formatWhatsAppResult({
    title: `Sunset Claim — ${run.phase}`,
    seed: run.seed,
    scores: [`Days survived: ${daysSurvived}/${RUN_DAYS} · Relics: ${relics}`, `Score: ${score}`],
    url: window.location.href,
  });
  void copyWhatsAppResult(result, { status: shareStatus, fallback: shareFallback });
});

mountSeedControls(document.querySelector("#seed-controls"), (seed) => {
  clearTimeout(nightTimer);
  island.querySelectorAll(".shot").forEach((shot) => shot.remove());
  mode = "Gather";
  shareStatus.hidden = true;
  shareFallback.hidden = true;
  run = startRun(seed);
  render();
}, { replayLabel: "Replay Seed", daily: true });
