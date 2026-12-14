import { sizeCanvas } from "../kit/canvas";
import { mountHud, releasePointerFocus } from "../kit/hud";
import { createStepper } from "../kit/timestep";
import "./beltline.css";
import { type Brush, type Camera, draw, drawIcon, fitGrid, panBy, tileUnder, zoomAbout } from "./render";
import {
  type BuildingKind, buildingAt, contract, contractProgress, createRun, demolish, generateMap, inBounds, type Item,
  onHub, paintBelt, place, rotate, type Run, step, ticksPerSecond, type Tile, turned, type Vector, veinAt,
} from "./sim";

const buildingNames: Record<BuildingKind, string> = {
  extractor: "Extractor",
  belt: "Belt",
  splitter: "Splitter",
  processor: "Processor",
  beacon: "Overclock Beacon",
};
const itemNames: Record<Item, string> = {
  "iron-ore": "Iron Ore",
  "copper-ore": "Copper Ore",
  coal: "Coal",
  "iron-plate": "Iron Plate",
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
/** Longest frame the pan clock counts, matching the Slice Kit stepper's 250 ms clamp. */
const maxFrameSeconds = 0.25;
/** Canvas pixels kept clear above and below the grid for the HUD and the palette. */
const panelMargin = 80;
/** What a drag does, by the mouse button that started it: left, middle, right. */
const dragActions = ["build", "pan", "demolish"] as const;
/** The Contract's item as the readouts count it, such as "Iron Plates". */
const contractItems = `${itemNames[contract.item]}s`;

const canvas = document.querySelector<HTMLCanvasElement>(".grid")!;
const palette = document.querySelector<HTMLElement>(".palette")!;
const progress = document.querySelector<HTMLOutputElement>(".contract output")!;
const inspector = document.querySelector<HTMLOutputElement>(".inspector")!;
const result = document.querySelector("dialog")!;

let run: Run;
let context: CanvasRenderingContext2D;
/** Where the pointer is over the grid canvas, in viewport pixels. */
let pointer: { clientX: number; clientY: number } | null = null;
let resultShown = false;
const camera: Camera = { x: 0, y: 0, zoom: 1 };
const brush: Brush = { kind: "extractor", dir: "east" };
const heldKeys = new Set<string>();
/** The drag in progress and where the pointer last was. */
let drag: { action: typeof dragActions[number]; tile: Tile; x: number; y: number } | null = null;

function resize() {
  context = sizeCanvas(canvas, window.innerWidth, window.innerHeight);
}

// The canvas fills the viewport, so viewport coordinates are canvas coordinates.
const tileAtPointer = ({ clientX, clientY }: { clientX: number; clientY: number }) => tileUnder(camera, clientX, clientY);

function select(kind: BuildingKind) {
  brush.kind = kind;
  [...palette.children].forEach((button, i) => button.setAttribute("aria-pressed", String(paletteKinds[i] === kind)));
}

paletteKinds.forEach((kind, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-keyshortcuts", String(i + 1));
  // The label names the button even where a narrow window hides its text.
  button.setAttribute("aria-label", buildingNames[kind]);
  button.innerHTML = `<canvas></canvas><span>${buildingNames[kind]}</span><kbd>${i + 1}</kbd>`;
  drawIcon(sizeCanvas(button.querySelector("canvas")!, 28, 28), kind, 28);
  button.addEventListener("click", () => select(kind));
  palette.append(button);
});
releasePointerFocus(palette);
select(brush.kind);

canvas.addEventListener("pointerdown", event => {
  const action = dragActions[event.button];
  if (drag || !action) return;
  pointer = event;
  const tile = tileAtPointer(event);
  // Capture keeps the drag alive when the pointer crosses the HUD or leaves the window.
  canvas.setPointerCapture(event.pointerId);
  drag = { action, tile, x: event.clientX, y: event.clientY };
  if (action === "build") place(run, brush.kind, tile, brush.dir);
  else if (action === "demolish") demolish(run, tile);
});

canvas.addEventListener("pointermove", event => {
  pointer = event;
  if (!drag) return;
  const tile = tileAtPointer(event);
  if (drag.action === "pan") panBy(camera, drag.x - event.clientX, drag.y - event.clientY);
  else if (drag.action === "demolish") demolish(run, tile);
  else if (brush.kind === "belt") paintBelt(run, drag.tile, tile);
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

window.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  const picked = paletteKinds[Number(key) - 1];
  if (key in panKeys) {
    heldKeys.add(key);
  } else if (picked) {
    select(picked);
  } else if (key === "r" && !event.repeat) {
    // R turns the building under the pointer, or the next one to be placed when there is none.
    if (!pointer || !rotate(run, tileAtPointer(pointer))) brush.dir = turned(brush.dir, 1);
  }
});
window.addEventListener("keyup", event => heldKeys.delete(event.key.toLowerCase()));
window.addEventListener("blur", () => heldKeys.clear());
window.addEventListener("resize", resize);

function describe(tile: Tile) {
  if (onHub(run, tile)) return "Hub";
  const building = buildingAt(run, tile);
  const vein = veinAt(run, tile);
  const parts = [];
  if (building) parts.push(`${buildingNames[building.kind]} facing ${building.dir}`);
  if (vein) parts.push(`${itemNames[vein.ore]} Vein, ${vein.amount} left`);
  if (parts.length) return parts.join(" on ");
  return inBounds(run, tile) ? "Open ground" : "";
}

/** Writes a readout only when it changes, so an idle frame leaves the live regions alone. */
function show(output: HTMLOutputElement, text: string) {
  if (output.value !== text) output.value = text;
}

function showResult() {
  const seconds = Math.floor(run.tick / ticksPerSecond);
  result.querySelector("h2")!.textContent = `${contract.title} complete`;
  result.querySelector("p")!.textContent =
    `${contract.quota} ${contractItems} delivered in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}.`;
  resultShown = true;
  result.showModal();
}

const advance = createStepper(() => step(run));
let lastFrame = performance.now();

function frame(now: number) {
  const seconds = Math.min((now - lastFrame) / 1000, maxFrameSeconds);
  lastFrame = now;
  advance(seconds);
  for (const key of heldKeys) panBy(camera, panKeys[key].x * panSpeed * seconds, panKeys[key].y * panSpeed * seconds);
  const hover = pointer && tileAtPointer(pointer);
  draw(context, { run, camera, width: window.innerWidth, height: window.innerHeight, hover, brush });
  show(progress, `${contractProgress(run)} / ${contract.quota} ${contractItems}`);
  show(inspector, hover ? describe(hover) : "");
  if (run.status === "complete" && !resultShown) showResult();
  requestAnimationFrame(frame);
}

document.querySelector(".contract-title")!.textContent = contract.title;
resize();
const hud = mountHud(document.body, seed => {
  run = createRun(generateMap(seed));
  resultShown = false;
  // The result dialog can open mid-drag and swallow the pointerup that would have ended it.
  drag = null;
  result.close();
  fitGrid(camera, run, window.innerWidth, window.innerHeight, panelMargin);
});
hud.mountReplayControls(result);
// The HUD starts the first Run in a microtask, which lands before the first frame.
requestAnimationFrame(frame);
