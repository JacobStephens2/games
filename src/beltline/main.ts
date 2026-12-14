import { sizeCanvas } from "../kit/canvas";
import { mountHud } from "../kit/hud";
import { createStepper } from "../kit/timestep";
import "./beltline.css";
import { type Brush, type Camera, draw, drawIcon, tileSize } from "./render";
import {
  type BuildingKind, buildingAt, contract, createRun, demolish, dirs, generateMap, type Item, onHub, paintBelt,
  place, rotate, type Run, step, type Tile, veinAt,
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
const palette = Object.keys(buildingNames) as BuildingKind[];
const panKeys: Record<string, Tile> = {
  w: { x: 0, y: -1 }, arrowup: { x: 0, y: -1 },
  a: { x: -1, y: 0 }, arrowleft: { x: -1, y: 0 },
  s: { x: 0, y: 1 }, arrowdown: { x: 0, y: 1 },
  d: { x: 1, y: 0 }, arrowright: { x: 1, y: 0 },
};
/** Screen pixels a second. */
const panSpeed = 700;
/** Screen pixels kept clear above and below the grid for the HUD and the palette. */
const panelMargin = 80;

const canvas = document.querySelector<HTMLCanvasElement>(".grid")!;
const toolbar = document.querySelector<HTMLElement>(".palette")!;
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
/** The button and last position of the drag in progress. */
let drag: { button: number; tile: Tile; x: number; y: number } | null = null;

function resize() {
  context = sizeCanvas(canvas, window.innerWidth, window.innerHeight);
}

/** Centres the whole grid in the viewport, scaled to fit between the HUD and the palette. */
function fitCamera() {
  const width = run.width * tileSize;
  const height = run.height * tileSize;
  camera.zoom = Math.min(window.innerWidth / width, (window.innerHeight - panelMargin * 2) / height);
  camera.x = (width - window.innerWidth / camera.zoom) / 2;
  camera.y = (height - window.innerHeight / camera.zoom) / 2;
}

function tileUnder({ clientX, clientY }: { clientX: number; clientY: number }) {
  return {
    x: Math.floor((camera.x + clientX / camera.zoom) / tileSize),
    y: Math.floor((camera.y + clientY / camera.zoom) / tileSize),
  };
}

function select(kind: BuildingKind) {
  brush.kind = kind;
  [...toolbar.children].forEach((button, i) => button.setAttribute("aria-pressed", String(palette[i] === kind)));
}

palette.forEach((kind, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-keyshortcuts", String(i + 1));
  // The label names the button even where a narrow window hides its text.
  button.setAttribute("aria-label", buildingNames[kind]);
  button.innerHTML = `<canvas></canvas><span>${buildingNames[kind]}</span><kbd>${i + 1}</kbd>`;
  drawIcon(sizeCanvas(button.querySelector("canvas")!, 28, 28), kind, 28);
  button.addEventListener("click", () => select(kind));
  toolbar.append(button);
});
select(brush.kind);

canvas.addEventListener("pointerdown", event => {
  if (drag) return;
  pointer = event;
  const tile = tileUnder(event);
  // Capture keeps the drag alive when the pointer crosses the HUD or leaves the window.
  canvas.setPointerCapture(event.pointerId);
  drag = { button: event.button, tile, x: event.clientX, y: event.clientY };
  if (event.button === 0) place(run, brush.kind, tile, brush.dir);
  else if (event.button === 2) demolish(run, tile);
});

canvas.addEventListener("pointermove", event => {
  pointer = event;
  if (!drag) return;
  const tile = tileUnder(event);
  if (drag.button === 1) {
    camera.x -= (event.clientX - drag.x) / camera.zoom;
    camera.y -= (event.clientY - drag.y) / camera.zoom;
  } else if (drag.button === 2) {
    demolish(run, tile);
  } else if (brush.kind === "belt") {
    paintBelt(run, drag.tile, tile);
  }
  drag = { button: drag.button, tile, x: event.clientX, y: event.clientY };
});

function endDrag() {
  drag = null;
}
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("pointerleave", () => { pointer = null; });
canvas.addEventListener("contextmenu", event => event.preventDefault());

canvas.addEventListener("wheel", event => {
  event.preventDefault();
  // Keep the world point under the pointer still while the zoom changes around it.
  const x = camera.x + event.clientX / camera.zoom;
  const y = camera.y + event.clientY / camera.zoom;
  camera.zoom = Math.min(3, Math.max(0.4, camera.zoom * Math.exp(-event.deltaY * 0.0015)));
  camera.x = x - event.clientX / camera.zoom;
  camera.y = y - event.clientY / camera.zoom;
}, { passive: false });

window.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  const picked = palette[Number(key) - 1];
  if (key in panKeys) {
    heldKeys.add(key);
  } else if (picked) {
    select(picked);
  } else if (key === "r" && !event.repeat) {
    // R turns the building under the pointer, or the next one to be placed when there is none.
    if (!pointer || !rotate(run, tileUnder(pointer))) brush.dir = dirs[(dirs.indexOf(brush.dir) + 1) % 4];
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
  return tile.x >= 0 && tile.x < run.width && tile.y >= 0 && tile.y < run.height ? "Open ground" : "";
}

/** Writes a readout only when it changes, so an idle frame leaves the live regions alone. */
function show(output: HTMLOutputElement, text: string) {
  if (output.value !== text) output.value = text;
}

function showResult() {
  const seconds = Math.floor(run.tick / 60);
  result.querySelector("h2")!.textContent = `${contract.title} complete`;
  result.querySelector("p")!.textContent =
    `${contract.quota} ${itemNames[contract.item]}s delivered in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}.`;
  resultShown = true;
  result.showModal();
}

const advance = createStepper(() => step(run));
let lastFrame = performance.now();

function frame(now: number) {
  const seconds = Math.min((now - lastFrame) / 1000, 0.25);
  lastFrame = now;
  advance(seconds);
  for (const key of heldKeys) {
    camera.x += panKeys[key].x * panSpeed * seconds / camera.zoom;
    camera.y += panKeys[key].y * panSpeed * seconds / camera.zoom;
  }
  const hover = pointer && tileUnder(pointer);
  draw(context, { run, camera, width: window.innerWidth, height: window.innerHeight, hover, brush });
  show(progress, `${run.delivered[contract.item] ?? 0} / ${contract.quota} ${itemNames[contract.item]}s`);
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
  fitCamera();
});
hud.mountReplayControls(result);
// The HUD starts the first Run in a microtask, which lands before the first frame.
requestAnimationFrame(frame);
