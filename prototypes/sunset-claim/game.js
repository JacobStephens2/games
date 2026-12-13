import { mountSeedControls } from "../shared/seed-controls.js";
import {
  act, BOARD_SIZE, BUILD_COSTS, CAMPFIRE_HEALTH, DAYLIGHT, endDay, startRun, tickNight, tileAction,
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
const nightTickMs = 950;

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
const endDayButton = document.querySelector("#end-day");
const tools = document.querySelectorAll("#tools button");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let run;
let mode;
let nightTimer;
let showHint;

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

function renderTile(tile, index) {
  const { button, symbol, marker, coordinates } = squares[index];
  const piece = tile.revealed ? tile.building?.kind ?? tile.terrain : "Fog";
  const [glyph, style] = pieces[piece];
  const action = tileAction(run, index, mode);
  const raiders = run.raid.position === index ? run.raid.raiders : 0;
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
  button.classList.toggle("wall-hit", run.raid.wallHit && run.raid.position === index);
  button.classList.toggle("firing", run.raid.firingTowers.includes(index));
  symbol.textContent = extinguished ? "✕" : glyph;
  marker.textContent = raiders ? `⚔${raiders}` : "";
  marker.hidden = raiders === 0;
}

function render() {
  const isDay = run.phase === "Day";
  game.dataset.phase = run.phase;
  phase.textContent = run.phase === "Complete" ? "Night resolved" : run.phase;
  daylight.textContent = `${run.daylight} / ${DAYLIGHT}`;
  campfire.textContent = `${run.campfireHealth} / ${CAMPFIRE_HEALTH}`;
  for (const [resource, output] of Object.entries(resourceReadouts)) {
    output.textContent = run.resources[resource];
  }

  shore.dataset.edge = run.raid.edge;
  raidDirection.textContent = raidArrows[run.raid.edge];
  raidWarning.textContent = `Raid from the ${run.raid.edge}`;
  const message = showHint ? firstHint : run.message || "Choose an outlined tile.";
  if (report.textContent !== message) report.textContent = message;
  endDayButton.disabled = !isDay;
  for (const tool of tools) {
    tool.disabled = !isDay || (tool.dataset.mode !== "Gather" && !canBuild(tool.dataset.mode));
    tool.setAttribute("aria-pressed", String(tool.dataset.mode === mode));
  }
  run.tiles.forEach(renderTile);
}

function animateTowerFire() {
  if (reducedMotion.matches || !run.raid.firingTowers.length) return;
  const target = squares[run.raid.position].button.getBoundingClientRect();
  for (const index of run.raid.firingTowers) {
    const button = squares[index].button;
    const source = button.getBoundingClientRect();
    const shot = document.createElement("span");
    shot.className = "shot";
    shot.setAttribute("aria-hidden", "true");
    button.append(shot);
    const flight = shot.animate(
      [{ transform: "translate(0, 0)" }, { transform: `translate(${target.x - source.x}px, ${target.y - source.y}px)` }],
      { duration: 300, easing: "ease-in" },
    );
    flight.onfinish = () => shot.remove();
  }
}

function update(next) {
  run = next;
  if (run.phase === "Day" && mode !== "Gather" && !canBuild(mode)) mode = "Gather";
  render();
  animateTowerFire();
  if (run.phase === "Night") {
    nightTimer = setTimeout(() => update(tickNight(run)), nightTickMs);
  }
}

function playTile(index) {
  if (run.phase !== "Day") return;
  const next = act(run, index, mode);
  if (next === run && !showHint) return;
  showHint = false;
  update(next);
}

endDayButton.addEventListener("click", () => {
  showHint = false;
  update(endDay(run));
});

mountSeedControls(document.querySelector("#seed-controls"), (seed) => {
  clearTimeout(nightTimer);
  mode = "Gather";
  showHint = true;
  update(startRun(seed));
});
