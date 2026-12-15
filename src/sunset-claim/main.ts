import "./sunset-claim.css";
import { sizeCanvas } from "../kit/canvas";
import { mountHud, releasePointerFocus } from "../kit/hud";
import { mountShareCard } from "../kit/share";
import { createStepper, stepsPerSecond } from "../kit/timestep";
import { mountVote } from "../kit/vote-controls";
import { cueFor, cues, type Cue } from "./cues";
import {
  describeEvents, describeTile, forecast, outcomeLine, scorecardRows, shareMetrics, shortfall, whyNot,
} from "./describe";
import {
  act, campfireTile, canAfford, createIsland, endDay, tickNight, tileAction, type Island, type Tool,
} from "./island";
import { layoutFor, tileAtPoint, type Layout } from "./layout";
import { drawIsland } from "./render";
import {
  boardSize, columnOf, fullCampfire, fullDaylight, nightCount, rowOf, structureKinds, structures, tileAt,
} from "./rules";

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const main = find("main");
const canvas = find<HTMLCanvasElement>("canvas");
const frame = find(".board");
const panel = find(".panel");
const endDayButton = find<HTMLButtonElement>("#end-day");
const result = find<HTMLDialogElement>("#result");
mountVote(find("#vote"), { slug: "sunset-claim", title: "Sunset Claim" });
const stillMotion = matchMedia("(prefers-reduced-motion: reduce)");

/** Fixed steps between Night ticks: long enough to read a volley, short enough to keep the raid tense. */
const beatSteps = Math.round(0.62 * stepsPerSecond);
/** Fixed steps the sky takes to turn between sunset and midnight. */
const duskSteps = 1.1 * stepsPerSecond;

const tools: readonly Tool[] = ["Gather", ...structureKinds];
const toolButtons = new Map(tools.map((tool, index) => {
  const button = document.createElement("button");
  button.type = "button";
  const key = String(index + 1);
  button.setAttribute("aria-keyshortcuts", key);
  // Two spans, so a phone can stack the cost where a laptop sets it on one line.
  const cost = tool === "Gather" ? null : structures[tool].cost;
  const price = cost ? `<span>${cost.Wood} Wood</span><span>${cost.Stone} Stone</span>` : "";
  const name = tool === "Gather" ? "Explore / Gather" : tool;
  button.innerHTML = `<kbd aria-hidden="true">${key}</kbd> ${name}<small>${price}</small>`;
  button.addEventListener("click", () => selectTool(tool));
  find(".tools").append(button);
  return [tool, button];
}));

let island: Island;
let tool: Tool = "Gather";
/** The tile the pointer and the keyboard act on. */
let cursor = campfireTile;
/** The island before the latest Night tick, which the board slides the raids from. */
let before: Island | null = null;
/** When the island last changed, for the board's effects. */
let since = 0;
/** Why the latest press did nothing, shown until the next command. */
let notice = "";
/** Fixed steps since the last Night tick. */
let beat = 0;
/** 0 under the Daylight sunset, 1 at midnight. */
let dusk = 0;
let layout: Layout;
let context: CanvasRenderingContext2D;
const shadeCanvas = document.createElement("canvas");
let shade: CanvasRenderingContext2D;

function play(cue: Cue | null) {
  if (!cue) return;
  if ("pluck" in cue) void hud.playPluck(cue.pluck);
  else void hud.playNotes(cue.notes);
}

const midnight = () => island.phase === "Nightfall" || island.phase === "Defeat" ? 1 : 0;

/** Takes the island a command or a Night tick produced, sounds it and shows where the Run now stands. */
function settle(next: Island, earlier: Island | null) {
  before = earlier;
  island = next;
  since = performance.now();
  notice = "";
  beat = 0;
  play(cueFor(island));
  if (island.result) showResult();
  render();
}

function selectTool(next: Tool) {
  if (island.phase !== "Daylight") return;
  tool = next;
  notice = tool !== "Gather" && !canAfford(island, tool) ? shortfall(island, tool) : "";
  play(cues.tool);
  render();
}

/** Acts on a tile with the tool in hand, or says why nothing happened. */
function press(tile: number) {
  cursor = tile;
  if (island.phase !== "Daylight") {
    render();
    return;
  }
  if (tileAction(island, tile, tool)) {
    const next = act(island, tile, tool);
    settle(next, null);
    // The last Daylight action brings Nightfall with it.
    if (next.phase === "Nightfall") play(cues.nightfall);
    return;
  }
  notice = whyNot(island, tile, tool);
  play(cues.refuse);
  render();
}

function finishDay() {
  if (island.phase === "Daylight") settle(endDay(island), null);
}

function moveCursor(rows: number, columns: number) {
  const onBoard = (line: number) => Math.min(boardSize - 1, Math.max(0, line));
  cursor = tileAt(onBoard(rowOf(cursor) + rows), onBoard(columnOf(cursor) + columns));
  notice = "";
  render();
}

function showResult() {
  play(island.phase === "Victory" ? cues.victory : cues.defeat);
  result.dataset.result = island.phase.toLowerCase();
  find("#result-title").textContent = island.phase;
  find("#result-summary").textContent = outcomeLine(island);
  find("#scorecard").replaceChildren(...scorecardRows(island).flatMap(([label, value]) => {
    const term = document.createElement("dt");
    term.textContent = label;
    const detail = document.createElement("dd");
    detail.textContent = value;
    return [term, detail];
  }));
  const share = find("#share");
  share.replaceChildren();
  mountShareCard(share, { title: "Sunset Claim", seed: island.seed, metrics: shareMetrics(island), url: location.href });
  result.showModal();
}

function reportText() {
  if (notice) return notice;
  const latest = describeEvents(island);
  if (latest) return latest;
  if (island.result) return outcomeLine(island);
  return `Daylight ${island.night} of ${nightCount}. Explore the Fog, gather Wood and Stone, and fortify before Nightfall.`;
}

function render() {
  const daylight = island.phase === "Daylight";
  main.dataset.phase = island.phase;
  find("#phase").textContent = island.result ? island.phase : `${island.phase} ${island.night} of ${nightCount}`;
  find("#night").textContent = `${island.night}/${nightCount}`;
  find("#daylight").textContent = `${island.daylight}/${fullDaylight}`;
  find("#campfire").textContent = `${island.campfire}/${fullCampfire}`;
  find("#wood").textContent = `${island.stock.Wood}`;
  find("#stone").textContent = `${island.stock.Stone}`;
  find("#relics").textContent = `${island.stock.Relics}`;
  find("#report").textContent = reportText();
  find("#inspect").textContent = describeTile(island, cursor, tool);

  const lines = forecast(island);
  find("#forecast").replaceChildren(...(lines.length ? lines : ["No raiders left."]).map(text => {
    const item = document.createElement("li");
    item.textContent = text;
    return item;
  }));

  for (const [key, button] of toolButtons) {
    // A structure out of reach stays pressable: the field report says what it costs.
    button.disabled = !daylight;
    button.setAttribute("aria-pressed", String(key === tool));
    button.classList.toggle("short", key !== "Gather" && !canAfford(island, key));
  }
  endDayButton.disabled = !daylight;
  if (stillMotion.matches) dusk = midnight();
}

/** Draws the board at a moment in time. Without motion it draws every animation at rest. */
function draw(now: number) {
  if (!island) return;
  drawIsland(context, shade, layout, { island, before, since, tool, cursor, dusk }, stillMotion.matches ? null : now);
}

/** One fixed step of presentation time: the sky turns, and at Nightfall the raid keeps its beat. */
const step = createStepper(() => {
  const target = midnight();
  dusk = target > dusk ? Math.min(target, dusk + 1 / duskSteps) : Math.max(target, dusk - 1 / duskSteps);
  if (island.phase !== "Nightfall" || ++beat < beatSteps) return;
  const next = tickNight(island);
  // Each new Daylight starts with Explore / Gather in hand.
  if (next.phase === "Daylight") tool = "Gather";
  settle(next, island);
});

let lastFrame = performance.now();
function animate(now: number) {
  if (island) step((now - lastFrame) / 1000);
  lastFrame = now;
  draw(now);
  requestAnimationFrame(animate);
}

function resize() {
  const size = Math.floor(frame.clientWidth);
  layout = layoutFor(size);
  context = sizeCanvas(canvas, size, size);
  shade = sizeCanvas(shadeCanvas, size, size);
  draw(performance.now());
}

new ResizeObserver(resize).observe(frame);
resize();

const hud = mountHud(document.body, seed => {
  tool = "Gather";
  cursor = campfireTile;
  dusk = 0;
  settle(createIsland(seed), null);
  // After the new Run is dealt, so the close handler below sees a Run that is no longer over.
  result.close();
});
hud.mountReplayControls(find("#restart"));
// The result holds the Run's only scorecard and Share Card, so Escape must not put it away. A browser lets a
// second Escape through without asking, so a result that closes while its Run is still over opens again.
result.addEventListener("cancel", event => event.preventDefault());
result.addEventListener("close", () => {
  if (island.result) result.showModal();
});
requestAnimationFrame(animate);

// As in the Run HUD: a button pressed with a mouse or finger gives focus back, so Space and Enter still
// act on the cursor tile. Keyboard activation (detail 0) keeps focus.
releasePointerFocus(panel);
endDayButton.addEventListener("click", finishDay);

const tileUnder = (event: MouseEvent) => {
  const bounds = canvas.getBoundingClientRect();
  return tileAtPoint(layout, event.clientX - bounds.left, event.clientY - bounds.top);
};
canvas.addEventListener("pointermove", event => {
  if (event.pointerType !== "mouse" || !island) return;
  const tile = tileUnder(event);
  if (tile === null || tile === cursor) return;
  cursor = tile;
  notice = "";
  render();
});
canvas.addEventListener("click", event => {
  const tile = tileUnder(event);
  if (tile !== null && island) press(tile);
});

const cursorKeys: Record<string, [rows: number, columns: number]> = {
  arrowup: [-1, 0], w: [-1, 0],
  arrowdown: [1, 0], s: [1, 0],
  arrowleft: [0, -1], a: [0, -1],
  arrowright: [0, 1], d: [0, 1],
};

window.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey || result.open || !island) return;
  const key = event.key.toLowerCase();
  // A held key repeats: only cursor moves should. A held Enter would explore a tile and then harvest it.
  if (event.repeat && !cursorKeys[key]) return;
  const picked = tools[Number(key) - 1];
  if (picked) {
    selectTool(picked);
  } else if (cursorKeys[key]) {
    // Arrow keys would otherwise scroll the page.
    event.preventDefault();
    moveCursor(...cursorKeys[key]);
  } else if (key === "enter" || key === " ") {
    // A focused control keeps Enter and Space for itself.
    if (event.target instanceof HTMLElement && event.target.closest("button, a, summary")) return;
    event.preventDefault();
    press(cursor);
  } else if (key === "e") {
    finishDay();
  }
});
