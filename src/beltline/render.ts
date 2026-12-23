import {
  beltTicks, type Building, type BuildingKind, buildingAt, canPlace, type Congestion, congestion, currentContract,
  type Dir, dirs, entries, extractTicks, hubSize, inBounds, type Item, opposite, outputs, overclock, type RecipeId,
  recipes, type Run, type Tile, tileAt, vectors,
} from "./sim";

/** World pixels per tile at zoom 1. */
const tileSize = 40;

/** A position in pixels: on the canvas, or in the world the camera looks at. */
interface Point { x: number; y: number }

export interface Camera {
  /** World point at the canvas's top-left corner. */
  x: number;
  y: number;
  zoom: number;
}

const minZoom = 0.4;
const maxZoom = 3;

/** The tile under a canvas point. It may lie outside the grid. */
export function tileUnder(camera: Camera, canvasX: number, canvasY: number): Tile {
  return {
    x: Math.floor((camera.x + canvasX / camera.zoom) / tileSize),
    y: Math.floor((camera.y + canvasY / camera.zoom) / tileSize),
  };
}

/** Slides the view by a distance in canvas pixels. */
export function panBy(camera: Camera, dx: number, dy: number) {
  camera.x += dx / camera.zoom;
  camera.y += dy / camera.zoom;
}

/** Scales the zoom while the world point under the canvas point stays where it is. */
export function zoomAbout(camera: Camera, canvasX: number, canvasY: number, factor: number) {
  const zoom = Math.min(maxZoom, Math.max(minZoom, camera.zoom * factor));
  camera.x += canvasX / camera.zoom - canvasX / zoom;
  camera.y += canvasY / camera.zoom - canvasY / zoom;
  camera.zoom = zoom;
}

/** Centres the grid between the HUD panels, within the same zoom bounds as the wheel. */
export function fitGrid(camera: Camera, run: Run, width: number, height: number, margin: { horizontal: number; vertical: number }) {
  const gridWidth = run.width * tileSize;
  const gridHeight = run.height * tileSize;
  const fitWidth = (width - margin.horizontal * 2) / gridWidth;
  const fitHeight = (height - margin.vertical * 2) / gridHeight;
  camera.zoom = Math.min(maxZoom, Math.max(minZoom, Math.min(fitWidth, fitHeight)));
  camera.x = (gridWidth - width / camera.zoom) / 2;
  camera.y = (gridHeight - height / camera.zoom) / 2;
}

/** What the next click builds. `recipe` is the Recipe a Processor is placed with. */
export interface Brush { kind: BuildingKind; dir: Dir; recipe: RecipeId }

export interface Scene {
  run: Run;
  camera: Camera;
  width: number;
  height: number;
  hover: Tile | null;
  brush: Brush;
}

const lime = "#c7fa69";
const amber = "#ffcf55";
const alarm = "#ff6b6b";
/** An Overclock Beacon's ring with no Coal alight. */
const unlit = "#5d5870";

/** How each Item reads in the HUD and on the factory grid. */
export const itemDisplay: Record<Item, { one: string; many: string; color: string }> = {
  "iron-ore": { one: "Iron Ore", many: "Iron Ore", color: "#8fa9c4" },
  "copper-ore": { one: "Copper Ore", many: "Copper Ore", color: "#e0703a" },
  coal: { one: "Coal", many: "Coal", color: "#6a6078" },
  "iron-plate": { one: "Iron Plate", many: "Iron Plates", color: "#e6ecf5" },
  "copper-wire": { one: "Copper Wire", many: "Copper Wire", color: "#f7b267" },
  circuit: { one: "Circuit", many: "Circuits", color: "#3fbf8a" },
  "power-core": { one: "Power Core", many: "Power Cores", color: lime },
};

const outline = "#16121c";
const half = tileSize / 2;
const angle = (dir: Dir) => (dirs.indexOf(dir) - 1) * Math.PI / 2;
const center = ({ x, y }: Tile): Point => ({ x: x * tileSize + half, y: y * tileSize + half });

/** Traces each crafted Item's outline around a point. Ores are round nuggets. */
const itemShapes: Record<RecipeId, (context: CanvasRenderingContext2D, x: number, y: number) => void> = {
  "iron-plate": (context, x, y) => context.roundRect(x - 7, y - 5.5, 14, 11, 2),
  // A coil: a ring, filled by the even-odd rule.
  "copper-wire"(context, x, y) {
    context.arc(x, y, 6.5, 0, Math.PI * 2);
    context.moveTo(x + 2.5, y);
    context.arc(x, y, 2.5, 0, Math.PI * 2);
  },
  circuit: (context, x, y) => context.rect(x - 6, y - 6, 12, 12),
  // A six-sided cell.
  "power-core"(context, x, y) {
    for (let corner = 0; corner < 6; corner++) {
      context.lineTo(x + Math.cos(corner * Math.PI / 3) * 7.5, y + Math.sin(corner * Math.PI / 3) * 7.5);
    }
    context.closePath();
  },
};

function drawItem(context: CanvasRenderingContext2D, item: Item, x: number, y: number) {
  context.fillStyle = itemDisplay[item].color;
  context.strokeStyle = outline;
  context.lineWidth = 1.5;
  context.beginPath();
  if (item in itemShapes) itemShapes[item as RecipeId](context, x, y);
  else context.arc(x, y, 6, 0, Math.PI * 2);
  context.fill("evenodd");
  context.stroke();
  context.fillStyle = "#ffffff59";
  context.fillRect(x - 3.5, y - 4, 3, 1.5);
}

function drawGround(context: CanvasRenderingContext2D, run: Run) {
  context.fillStyle = "#221d2b";
  context.fillRect(0, 0, run.width * tileSize, run.height * tileSize);
  context.strokeStyle = "#382e44";
  context.lineWidth = 1;
  context.beginPath();
  for (let x = 0; x <= run.width; x++) {
    context.moveTo(x * tileSize, 0);
    context.lineTo(x * tileSize, run.height * tileSize);
  }
  for (let y = 0; y <= run.height; y++) {
    context.moveTo(0, y * tileSize);
    context.lineTo(run.width * tileSize, y * tileSize);
  }
  context.stroke();

  for (const vein of run.veins) {
    if (!vein) continue;
    const left = vein.x * tileSize;
    const top = vein.y * tileSize;
    const { color } = itemDisplay[vein.ore];
    context.globalAlpha = vein.amount > 0 ? 1 : 0.3;
    context.fillStyle = color + "38";
    context.fillRect(left + 1, top + 1, tileSize - 2, tileSize - 2);
    context.fillStyle = color;
    for (const [dx, dy, size] of [[8, 9, 7], [22, 6, 5], [14, 21, 6], [27, 18, 8], [7, 29, 5]]) {
      context.fillRect(left + dx, top + dy, size, size);
    }
  }
  context.globalAlpha = 1;

  // Every Obstacle is one rounded slab, and all of them are traced in a single path.
  context.fillStyle = "#4b4458";
  context.strokeStyle = outline;
  context.lineWidth = 2;
  context.beginPath();
  run.obstacles.forEach((obstacle, index) => {
    if (!obstacle) return;
    const { x, y } = tileAt(run, index);
    context.roundRect(x * tileSize + 5, y * tileSize + 8, tileSize - 10, tileSize - 14, 9);
  });
  context.fill();
  context.stroke();
}

/** The tiles a lit Overclock Beacon boosts, or the ones the brush's Beacon would. */
function drawBoostArea(context: CanvasRenderingContext2D, { x, y }: Tile, lit: boolean) {
  const reach = overclock.radius * 2 + 1;
  const left = (x - overclock.radius) * tileSize + 2;
  const top = (y - overclock.radius) * tileSize + 2;
  const size = reach * tileSize - 4;
  if (lit) {
    context.fillStyle = lime + "14";
    context.fillRect(left, top, size, size);
  }
  context.strokeStyle = lime + (lit ? "66" : "b3");
  context.lineWidth = 1.5;
  context.setLineDash([6, 5]);
  context.strokeRect(left, top, size, size);
  context.setLineDash([]);
}

/** Ore counts go on last so an Extractor never hides how much its vein has left. */
function drawVeinCounts(context: CanvasRenderingContext2D, run: Run) {
  context.font = "700 11px ui-monospace, monospace";
  context.textAlign = "right";
  context.textBaseline = "alphabetic";
  context.lineWidth = 3;
  context.strokeStyle = outline;
  context.fillStyle = "#faf8ff";
  for (const vein of run.veins) {
    if (!vein) continue;
    const x = (vein.x + 1) * tileSize - 3;
    const y = (vein.y + 1) * tileSize - 4;
    context.strokeText(String(vein.amount), x, y);
    context.fillText(String(vein.amount), x, y);
  }
}

/** How long the Hub's delivery ring lasts. */
const hubPulseTicks = 24;

function drawHub(context: CanvasRenderingContext2D, run: Run) {
  const size = hubSize * tileSize;
  const left = run.hub.x * tileSize;
  const top = run.hub.y * tileSize;
  context.fillStyle = outline;
  context.strokeStyle = lime;
  context.lineWidth = 3;
  context.beginPath();
  context.roundRect(left + 3, top + 3, size - 6, size - 6, 8);
  context.fill();
  context.stroke();
  // A ring spreads from the Hub as it takes an Item: lime when the Contract counted it, red when it was wasted.
  const sinceDelivery = run.lastDelivery ? run.tick - run.lastDelivery.tick : hubPulseTicks;
  if (run.lastDelivery && sinceDelivery < hubPulseTicks) {
    const spread = sinceDelivery / hubPulseTicks;
    context.globalAlpha = 1 - spread;
    context.strokeStyle = run.lastDelivery.wasted ? alarm : lime;
    context.beginPath();
    context.roundRect(left + 3 - spread * 9, top + 3 - spread * 9, size - 6 + spread * 18, size - 6 + spread * 18, 8 + spread * 9);
    context.stroke();
    context.globalAlpha = 1;
  }

  const quotas = entries(currentContract(run).quotas);
  context.fillStyle = lime;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "700 13px ui-monospace, monospace";
  context.fillText("HUB", left + size / 2, top + (quotas.length > 1 ? 15 : size / 2 - 11));
  // One row for each Item the Contract asks for: its shape, then how many the Hub has counted.
  context.font = "700 14px ui-monospace, monospace";
  context.textAlign = "left";
  quotas.forEach(([item, quota], row) => {
    const y = top + size / 2 + (quotas.length > 1 ? row * 20 - 2 : 9);
    drawItem(context, item, left + 17, y);
    context.fillStyle = "#faf8ff";
    context.fillText(`${run.counted[item] ?? 0}/${quota}`, left + 29, y + 1);
  });
}

/** The directions items travel as they come onto a Belt, read from the neighbours that push into it. */
function feeds(run: Run, tile: Tile, beltDir: Dir) {
  const entering = dirs.filter(dir => {
    if (dir === opposite(beltDir)) return false;
    const source = buildingAt(run, { x: tile.x - vectors[dir].x, y: tile.y - vectors[dir].y });
    return source !== null && outputs(source).includes(dir);
  });
  return entering.length ? entering : [beltDir];
}

/** A Belt's lane and chevron darken to amber when its Item is held up, and to red when it has stalled. */
const beltColors: Record<Congestion, { lane: string; chevron: string }> = {
  clear: { lane: "#3d3346", chevron: "#d9a273" },
  congested: { lane: "#6b4a1c", chevron: "#ffc15e" },
  stalled: { lane: "#7a2430", chevron: alarm },
};

/** Draws a Belt centred on `at`, bending from each side in `entering` toward `beltDir`. */
function drawBelt(
  context: CanvasRenderingContext2D, { x, y }: Point, beltDir: Dir, entering: Dir[], tick: number,
  state: Congestion = "clear",
) {
  const out = vectors[beltDir];
  const { lane, chevron } = beltColors[state];
  for (const [color, width] of [["#6b5a75", 28], [lane, 22]] as const) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineJoin = "round";
    context.beginPath();
    for (const dir of entering) {
      context.moveTo(x - vectors[dir].x * half, y - vectors[dir].y * half);
      context.lineTo(x, y);
      context.lineTo(x + out.x * half, y + out.y * half);
    }
    context.stroke();
  }
  // A chevron slides toward the exit so an empty Belt still shows which way it runs. It stops with the Belt.
  const slide = state === "clear" ? (tick % (beltTicks * 2)) / (beltTicks * 2) : 0.5;
  context.save();
  context.translate(x + out.x * (slide - 0.5) * half, y + out.y * (slide - 0.5) * half);
  context.rotate(angle(beltDir));
  context.globalAlpha *= Math.sin(slide * Math.PI);
  context.strokeStyle = chevron;
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(-3, -6);
  context.lineTo(3, 0);
  context.lineTo(-3, 6);
  context.stroke();
  context.restore();
}

type MachineKind = Exclude<BuildingKind, "belt">;

/** Fills and outlines the path that `trace` lays down. */
function drawBody(context: CanvasRenderingContext2D, color: string, trace: () => void) {
  context.fillStyle = color;
  context.strokeStyle = outline;
  context.lineWidth = 2;
  context.beginPath();
  trace();
  context.fill();
  context.stroke();
}

/** The arrow on a side that pushes items out, `quarterTurns` clockwise from the front. */
function drawOutput(context: CanvasRenderingContext2D, quarterTurns = 0) {
  context.save();
  context.rotate(quarterTurns * Math.PI / 2);
  context.fillStyle = outline;
  context.beginPath();
  context.moveTo(8, -5);
  context.lineTo(14, 0);
  context.lineTo(8, 5);
  context.closePath();
  context.fill();
  context.restore();
}

/** How a machine looks right now: a gauge from 0 to 1, and the colour of what it is working on. */
interface Look { gauge: number; accent: string }

/** Each machine, centred on the origin and facing east. */
const machines: Record<MachineKind, (context: CanvasRenderingContext2D, look: Look) => void> = {
  extractor(context, { gauge }) {
    drawBody(context, amber, () => context.roundRect(-15, -15, 30, 30, 5));
    context.fillStyle = outline;
    context.beginPath();
    context.arc(-2, 0, 8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = amber;
    context.beginPath();
    context.arc(-2, 0, 8, -Math.PI / 2, -Math.PI / 2 + gauge * Math.PI * 2);
    context.lineTo(-2, 0);
    context.fill();
    drawOutput(context);
  },
  splitter(context) {
    drawBody(context, "#8f7fe0", () => {
      context.moveTo(-15, 0);
      context.lineTo(0, -15);
      context.lineTo(15, 0);
      context.lineTo(0, 15);
      context.closePath();
    });
    for (const side of [-1, 0, 1]) drawOutput(context, side);
  },
  // The window fills in the colour of the Item its Recipe crafts.
  processor(context, { gauge, accent }) {
    drawBody(context, "#bd6033", () => context.roundRect(-15, -15, 30, 30, 5));
    context.fillStyle = outline;
    context.fillRect(-10, -9, 16, 18);
    context.fillStyle = accent;
    context.fillRect(-8, 7 - 14 * gauge, 12, 14 * gauge);
    context.fillRect(-13, -13, 5, 5);
    drawOutput(context);
  },
  // The ring is the Coal it holds, and it glows while that Coal burns.
  beacon(context, { gauge, accent }) {
    drawBody(context, "#2d2634", () => context.arc(0, 0, 13, 0, Math.PI * 2));
    context.lineWidth = 3;
    context.strokeStyle = unlit;
    context.beginPath();
    context.arc(0, 0, 7, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = accent;
    context.beginPath();
    context.arc(0, 0, 7, -Math.PI / 2, -Math.PI / 2 + gauge * Math.PI * 2);
    context.stroke();
  },
};

function drawMachine(context: CanvasRenderingContext2D, at: Point, kind: MachineKind, dir: Dir, look: Look) {
  context.save();
  context.translate(at.x, at.y);
  // An Overclock Beacon has no facing, so its gauge always starts from the top.
  if (kind !== "beacon") context.rotate(angle(dir));
  machines[kind](context, look);
  context.restore();
}

/** The colour a machine works in: a Processor takes its Recipe's Item colour, and a Beacon glows only while lit. */
function accentOf(kind: MachineKind, recipe: RecipeId, lit = true) {
  if (kind === "processor") return itemDisplay[recipe].color;
  if (kind === "beacon") return lit ? lime : unlit;
  return amber;
}

function gaugeOf(building: Exclude<Building, { kind: "belt" }>) {
  switch (building.kind) {
    case "extractor":
      return building.output ? 1 : building.progress / extractTicks;
    case "processor":
      return building.crafting ? Math.min(1, building.progress / recipes[building.recipe].ticks) : 0;
    case "beacon":
      return Math.min(1, (building.fuel + building.burning / overclock.burnTicks) / overclock.tank);
    case "splitter":
      return 0;
  }
}

function lookOf(building: Exclude<Building, { kind: "belt" }>): Look {
  const recipe = building.kind === "processor" ? building.recipe : "iron-plate";
  const lit = building.kind === "beacon" && building.burning > 0;
  return { gauge: gaugeOf(building), accent: accentOf(building.kind, recipe, lit) };
}

/** A red badge on the corner of a machine whose Item has stalled at its exit. */
function drawStallBadge(context: CanvasRenderingContext2D, x: number, y: number) {
  context.fillStyle = alarm;
  context.strokeStyle = outline;
  context.lineWidth = 1.5;
  context.beginPath();
  context.arc(x + 12, y - 12, 6, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = outline;
  context.fillRect(x + 11, y - 16, 2, 5);
  context.fillRect(x + 11, y - 10, 2, 2);
}

function drawBuildings(context: CanvasRenderingContext2D, run: Run) {
  const placed: [Tile, Building][] = [];
  run.buildings.forEach((building, index) => {
    if (building) placed.push([tileAt(run, index), building]);
  });
  for (const [tile, building] of placed) {
    if (building.kind === "beacon" && building.burning > 0) drawBoostArea(context, tile, true);
  }
  // Belts go down first so the items and machines beside them are never covered.
  for (const [tile, building] of placed) {
    if (building.kind !== "belt") continue;
    drawBelt(context, center(tile), building.dir, feeds(run, tile, building.dir), run.tick, congestion(building));
  }
  for (const [tile, building] of placed) {
    const { x, y } = center(tile);
    if (building.kind === "belt") {
      if (!building.item) continue;
      // The item rides from the edge it entered by to the centre, then out toward the exit.
      const along = building.progress / beltTicks * 2 - 1;
      const lane = vectors[along < 0 ? building.entered : building.dir];
      drawItem(context, building.item, x + lane.x * along * half, y + lane.y * along * half);
    } else {
      drawMachine(context, { x, y }, building.kind, building.dir, lookOf(building));
      if (building.kind === "splitter" && building.item) drawItem(context, building.item, x, y);
      if (congestion(building) === "stalled") drawStallBadge(context, x, y);
    }
  }
}

function drawBrush(context: CanvasRenderingContext2D, { run, hover, brush }: Scene) {
  if (!hover || !inBounds(run, hover)) return;
  const free = canPlace(run, brush.kind, hover);
  context.strokeStyle = free ? lime : "#faf8ff66";
  context.lineWidth = 2;
  context.strokeRect(hover.x * tileSize + 1, hover.y * tileSize + 1, tileSize - 2, tileSize - 2);
  if (!free) return;
  if (brush.kind === "beacon") drawBoostArea(context, hover, false);
  context.globalAlpha = 0.55;
  if (brush.kind === "belt") drawBelt(context, center(hover), brush.dir, [brush.dir], run.tick);
  else drawMachine(context, center(hover), brush.kind, brush.dir, { gauge: 0, accent: accentOf(brush.kind, brush.recipe) });
  context.globalAlpha = 1;
}

export function draw(context: CanvasRenderingContext2D, scene: Scene) {
  const { run, camera } = scene;
  context.save();
  context.fillStyle = "#10101b";
  context.fillRect(0, 0, scene.width, scene.height);
  context.scale(camera.zoom, camera.zoom);
  context.translate(-camera.x, -camera.y);
  drawGround(context, run);
  drawHub(context, run);
  drawBuildings(context, run);
  drawVeinCounts(context, run);
  drawBrush(context, scene);
  context.restore();
}

/** Draws one east-facing building into a palette button's icon of `size` CSS pixels. */
export function drawIcon(context: CanvasRenderingContext2D, kind: BuildingKind, size: number) {
  context.save();
  context.scale(size / tileSize, size / tileSize);
  context.translate(half, half);
  if (kind === "belt") drawBelt(context, { x: 0, y: 0 }, "east", ["east"], beltTicks);
  else drawMachine(context, { x: 0, y: 0 }, kind, "east", { gauge: 0.7, accent: accentOf(kind, "iron-plate") });
  context.restore();
}

/** Draws one Item into an icon of `size` CSS pixels, as it looks on a Belt. */
export function drawItemIcon(context: CanvasRenderingContext2D, item: Item, size: number) {
  context.save();
  context.scale(size / 20, size / 20);
  drawItem(context, item, 10, 10);
  context.restore();
}
