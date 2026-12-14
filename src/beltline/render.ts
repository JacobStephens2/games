import {
  beltTicks, type Building, type BuildingKind, buildingAt, canPlace, contract, type Dir, dirs, extractTicks,
  hubSize, type Item, outputs, recipes, type Run, type Tile, vectors,
} from "./sim";

/** World pixels per tile at zoom 1. */
export const tileSize = 40;

export interface Camera {
  /** World point at the canvas's top-left corner. */
  x: number;
  y: number;
  zoom: number;
}

export interface Brush { kind: BuildingKind; dir: Dir }

export interface Scene {
  run: Run;
  camera: Camera;
  width: number;
  height: number;
  hover: Tile | null;
  brush: Brush;
}

const itemColors: Record<Item, string> = {
  "iron-ore": "#8fa9c4",
  "copper-ore": "#e0703a",
  coal: "#6a6078",
  "iron-plate": "#e6ecf5",
};

const half = tileSize / 2;
const angle = (dir: Dir) => (dirs.indexOf(dir) - 1) * Math.PI / 2;
const center = ({ x, y }: Tile) => ({ x: x * tileSize + half, y: y * tileSize + half });

function drawItem(context: CanvasRenderingContext2D, item: Item, x: number, y: number) {
  context.fillStyle = itemColors[item];
  context.strokeStyle = "#16121c";
  context.lineWidth = 1.5;
  context.beginPath();
  if (item === "iron-plate") context.roundRect(x - 7, y - 5.5, 14, 11, 2);
  else context.arc(x, y, 6, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.fillStyle = "#ffffff59";
  context.fillRect(x - 3.5, y - 3.5, item === "iron-plate" ? 7 : 3, 2);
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
    context.globalAlpha = vein.amount > 0 ? 1 : 0.3;
    context.fillStyle = itemColors[vein.ore] + "38";
    context.fillRect(left + 1, top + 1, tileSize - 2, tileSize - 2);
    context.fillStyle = itemColors[vein.ore];
    for (const [dx, dy, size] of [[8, 9, 7], [22, 6, 5], [14, 21, 6], [27, 18, 8], [7, 29, 5]]) {
      context.fillRect(left + dx, top + dy, size, size);
    }
  }
  context.globalAlpha = 1;
}

/** Ore counts go on last so an Extractor never hides how much its vein has left. */
function drawVeinCounts(context: CanvasRenderingContext2D, run: Run) {
  context.font = "700 11px ui-monospace, monospace";
  context.textAlign = "right";
  context.textBaseline = "alphabetic";
  context.lineWidth = 3;
  context.strokeStyle = "#16121c";
  context.fillStyle = "#faf8ff";
  for (const vein of run.veins) {
    if (!vein) continue;
    const x = (vein.x + 1) * tileSize - 3;
    const y = (vein.y + 1) * tileSize - 4;
    context.strokeText(String(vein.amount), x, y);
    context.fillText(String(vein.amount), x, y);
  }
}

function drawHub(context: CanvasRenderingContext2D, run: Run) {
  const size = hubSize * tileSize;
  const left = run.hub.x * tileSize;
  const top = run.hub.y * tileSize;
  context.fillStyle = "#16121c";
  context.strokeStyle = "#c7fa69";
  context.lineWidth = 3;
  context.beginPath();
  context.roundRect(left + 3, top + 3, size - 6, size - 6, 8);
  context.fill();
  context.stroke();
  context.fillStyle = "#c7fa69";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "700 13px ui-monospace, monospace";
  context.fillText("HUB", left + size / 2, top + size / 2 - 11);
  context.fillStyle = "#faf8ff";
  context.font = "700 17px ui-monospace, monospace";
  context.fillText(`${run.delivered[contract.item] ?? 0}/${contract.quota}`, left + size / 2, top + size / 2 + 9);
}

/** The directions items travel as they come onto a Belt, read from the neighbours that push into it. */
function feeds(run: Run, tile: Tile, beltDir: Dir) {
  const entering = dirs.filter(dir => {
    if (dir === dirs[(dirs.indexOf(beltDir) + 2) % 4]) return false;
    const source = buildingAt(run, { x: tile.x - vectors[dir].x, y: tile.y - vectors[dir].y });
    return source !== null && outputs(source).includes(dir);
  });
  return entering.length ? entering : [beltDir];
}

/** Draws a Belt centred on `at`, bending from each side in `entering` toward `beltDir`. */
function drawBelt(context: CanvasRenderingContext2D, { x, y }: Tile, beltDir: Dir, entering: Dir[], tick: number) {
  const out = vectors[beltDir];
  for (const [color, width] of [["#6b5a75", 28], ["#3d3346", 22]] as const) {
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
  // A chevron slides toward the exit so an empty Belt still shows which way it runs.
  const slide = (tick % (beltTicks * 2)) / (beltTicks * 2);
  context.save();
  context.translate(x + out.x * (slide - 0.5) * half, y + out.y * (slide - 0.5) * half);
  context.rotate(angle(beltDir));
  context.globalAlpha *= Math.sin(slide * Math.PI);
  context.strokeStyle = "#d9a273";
  context.lineWidth = 2.5;
  context.beginPath();
  context.moveTo(-3, -6);
  context.lineTo(3, 0);
  context.lineTo(-3, 6);
  context.stroke();
  context.restore();
}

/** Draws a building centred on the origin and facing east. The caller rotates it into place. */
function drawMachine(context: CanvasRenderingContext2D, kind: Exclude<BuildingKind, "belt">, progress: number) {
  const bodies = { extractor: "#ffcf55", splitter: "#8f7fe0", processor: "#bd6033", beacon: "#2d2634" };
  context.fillStyle = bodies[kind];
  context.strokeStyle = "#16121c";
  context.lineWidth = 2;
  context.beginPath();
  if (kind === "splitter") {
    context.moveTo(-15, 0);
    context.lineTo(0, -15);
    context.lineTo(15, 0);
    context.lineTo(0, 15);
    context.closePath();
  } else if (kind === "beacon") {
    context.arc(0, 0, 13, 0, Math.PI * 2);
  } else {
    context.roundRect(-15, -15, 30, 30, 5);
  }
  context.fill();
  context.stroke();

  context.fillStyle = "#16121c";
  if (kind === "extractor") {
    context.beginPath();
    context.arc(-2, 0, 8, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#ffcf55";
    context.beginPath();
    context.arc(-2, 0, 8, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    context.lineTo(-2, 0);
    context.fill();
  } else if (kind === "processor") {
    context.fillRect(-10, -9, 16, 18);
    context.fillStyle = "#ffcf55";
    context.fillRect(-8, 7 - 14 * progress, 12, 14 * progress);
  } else if (kind === "beacon") {
    context.strokeStyle = "#c7fa69";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, 7, 0, Math.PI * 2);
    context.stroke();
    return;
  }
  // The output arrow. A Splitter also pushes out of both sides.
  context.fillStyle = "#16121c";
  for (const turn of kind === "splitter" ? [-1, 0, 1] : [0]) {
    context.save();
    context.rotate(turn * Math.PI / 2);
    context.beginPath();
    context.moveTo(8, -5);
    context.lineTo(14, 0);
    context.lineTo(8, 5);
    context.closePath();
    context.fill();
    context.restore();
  }
}

function machineProgress(building: Building) {
  if (building.kind === "extractor") return building.output ? 1 : building.progress / extractTicks;
  if (building.kind === "processor" && building.crafting) return building.progress / recipes[building.recipe].ticks;
  return 0;
}

/** Draws a Belt or a machine on its tile. A Belt bends from the sides in `entering`. */
function drawOnTile(context: CanvasRenderingContext2D, tile: Tile, { kind, dir }: Brush, entering: Dir[], run: Run, progress = 0) {
  const at = center(tile);
  if (kind === "belt") return drawBelt(context, at, dir, entering, run.tick);
  context.save();
  context.translate(at.x, at.y);
  context.rotate(angle(dir));
  drawMachine(context, kind, progress);
  context.restore();
}

function drawBuildings(context: CanvasRenderingContext2D, run: Run) {
  const placed: [Tile, Building][] = [];
  run.buildings.forEach((building, index) => {
    if (building) placed.push([{ x: index % run.width, y: Math.floor(index / run.width) }, building]);
  });
  // Belts go down first so the items and machines beside them are never covered.
  for (const [tile, building] of placed) {
    if (building.kind === "belt") drawOnTile(context, tile, building, feeds(run, tile, building.dir), run);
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
      drawOnTile(context, tile, building, [], run, machineProgress(building));
      if (building.kind === "splitter" && building.item) drawItem(context, building.item, x, y);
    }
  }
}

function drawBrush(context: CanvasRenderingContext2D, { run, hover, brush }: Scene) {
  if (!hover || hover.x < 0 || hover.y < 0 || hover.x >= run.width || hover.y >= run.height) return;
  const free = canPlace(run, brush.kind, hover);
  context.strokeStyle = free ? "#c7fa69" : "#faf8ff66";
  context.lineWidth = 2;
  context.strokeRect(hover.x * tileSize + 1, hover.y * tileSize + 1, tileSize - 2, tileSize - 2);
  if (!free) return;
  context.globalAlpha = 0.55;
  drawOnTile(context, hover, brush, [brush.dir], run);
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
  else drawMachine(context, kind, 0.7);
  context.restore();
}
