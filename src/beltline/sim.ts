import { createRandom } from "../kit/seed";

export type Ore = "iron-ore" | "copper-ore" | "coal";
export type Item = Ore | "iron-plate";
export type Dir = "north" | "east" | "south" | "west";

/** A grid position, counted in tiles from the top-left corner. */
export interface Tile { x: number; y: number }
/** A step between tiles. */
export interface Vector { x: number; y: number }
export interface Vein extends Tile { ore: Ore; amount: number }

export interface GameMap {
  width: number;
  height: number;
  /** Top-left tile of the 2×2 Hub. */
  hub: Tile;
  veins: Vein[];
}

export const dirs: readonly Dir[] = ["north", "east", "south", "west"];
export const vectors: Record<Dir, Vector> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

export const hubSize = 2;
export const ticksPerSecond = 60;

export function inBounds(grid: { width: number; height: number }, { x, y }: Tile) {
  return x >= 0 && x < grid.width && y >= 0 && y < grid.height;
}

/** One Ore Vein cluster grows in each quadrant, so every Seed surrounds the Hub. */
const clusterOres: readonly Ore[] = ["iron-ore", "iron-ore", "copper-ore", "coal"];

export function generateMap(seed: string): GameMap {
  const random = createRandom(seed);
  const width = 24;
  const height = 16;
  const hub = { x: width / 2 - 1, y: height / 2 - 1 };
  // Keep one clear tile around the Hub so every side can take a Belt.
  const nearHub = ({ x, y }: Tile) =>
    x >= hub.x - 1 && x <= hub.x + hubSize && y >= hub.y - 1 && y <= hub.y + hubSize;

  const veins: Vein[] = [];
  const taken = new Set<number>();
  const quadrants = random.shuffle([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
  clusterOres.forEach((ore, i) => {
    const [side, rise] = quadrants[i];
    const cluster = [{
      x: side < 0 ? random.nextInt(3, 8) : random.nextInt(15, 20),
      y: rise < 0 ? random.nextInt(2, 4) : random.nextInt(11, 13),
    }];
    taken.add(cluster[0].y * width + cluster[0].x);
    const size = random.nextInt(5, 7);
    while (cluster.length < size) {
      const from = random.pick(cluster);
      const step = vectors[random.pick(dirs)];
      const next = { x: from.x + step.x, y: from.y + step.y };
      const index = next.y * width + next.x;
      if (!inBounds({ width, height }, next) || taken.has(index) || nearHub(next)) continue;
      taken.add(index);
      cluster.push(next);
    }
    for (const tile of cluster) veins.push({ ...tile, ore, amount: random.nextInt(24, 40) });
  });
  return { width, height, hub, veins };
}

interface Extractor { kind: "extractor"; dir: Dir; progress: number; output: Item | null }
/** `entered` is the direction the item was travelling when it came onto the Belt. */
interface Belt { kind: "belt"; dir: Dir; item: Item | null; progress: number; entered: Dir }
/** `turn` is the side, counted clockwise from its left, that gets the next item. */
interface Splitter { kind: "splitter"; dir: Dir; item: Item | null; progress: number; turn: number }
/** `progress` counts ticks into the current craft, which began when the input was consumed. */
interface Processor {
  kind: "processor";
  dir: Dir;
  recipe: RecipeId;
  stock: Partial<Record<Item, number>>;
  crafting: boolean;
  progress: number;
  output: Item | null;
}
/** Placeable from the palette. Its boost to neighbouring buildings arrives with the later Contracts. */
interface Beacon { kind: "beacon"; dir: Dir }
export type Building = Extractor | Belt | Splitter | Processor | Beacon;
export type BuildingKind = Building["kind"];

export interface Run {
  width: number;
  height: number;
  hub: Tile;
  /** Indexed by `y * width + x`, like `buildings`. */
  veins: (Vein | null)[];
  buildings: (Building | null)[];
  delivered: Partial<Record<Item, number>>;
  /** Fixed 1/60 s steps simulated so far. The clock stops when the Run completes. */
  tick: number;
  status: "running" | "complete";
  /** Tile indices in the sequence buildings step. Cleared whenever the layout changes. */
  stepOrder: number[] | null;
}

export const extractTicks = ticksPerSecond;
export const beltTicks = 15;

interface Recipe { inputs: Partial<Record<Item, number>>; output: Item; ticks: number }
export type RecipeId = "iron-plate";
export const recipes: Record<RecipeId, Recipe> = {
  "iron-plate": { inputs: { "iron-ore": 1 }, output: "iron-plate", ticks: 90 },
};
export const contract: { title: string; item: Item; quota: number } = {
  title: "Contract 1",
  item: "iron-plate",
  quota: 24,
};

/** How many of the Contract's item the Hub has taken so far. */
export const contractProgress = (run: Run) => run.delivered[contract.item] ?? 0;

/** A Processor holds this many crafts' worth of each input before it turns more away. */
const stockedCrafts = 2;

export function createRun(map: GameMap): Run {
  const tiles = map.width * map.height;
  const veins: (Vein | null)[] = Array(tiles).fill(null);
  for (const vein of map.veins) veins[vein.y * map.width + vein.x] = { ...vein };
  return {
    width: map.width,
    height: map.height,
    hub: { ...map.hub },
    veins,
    buildings: Array(tiles).fill(null),
    delivered: {},
    tick: 0,
    status: "running",
    stepOrder: null,
  };
}

function indexOf(run: Run, tile: Tile) {
  return inBounds(run, tile) ? tile.y * run.width + tile.x : -1;
}

/** The tile at an index into `run.buildings` or `run.veins`. */
export const tileAt = (run: Run, index: number): Tile => ({ x: index % run.width, y: Math.floor(index / run.width) });

function neighbor(run: Run, index: number, dir: Dir) {
  const { x, y } = tileAt(run, index);
  return indexOf(run, { x: x + vectors[dir].x, y: y + vectors[dir].y });
}

export const veinAt = (run: Run, tile: Tile) => run.veins[indexOf(run, tile)] ?? null;
export const buildingAt = (run: Run, tile: Tile) => run.buildings[indexOf(run, tile)] ?? null;

export function onHub(run: Run, { x, y }: Tile) {
  return x >= run.hub.x && x < run.hub.x + hubSize && y >= run.hub.y && y < run.hub.y + hubSize;
}

/** `dir` after a number of clockwise quarter turns. */
export const turned = (dir: Dir, quarterTurns: number) => dirs[(dirs.indexOf(dir) + quarterTurns) % 4];
export const opposite = (dir: Dir) => turned(dir, 2);

const create: { [Kind in BuildingKind]: (dir: Dir) => Extract<Building, { kind: Kind }> } = {
  extractor: dir => ({ kind: "extractor", dir, progress: 0, output: null }),
  belt: dir => ({ kind: "belt", dir, item: null, progress: 0, entered: dir }),
  splitter: dir => ({ kind: "splitter", dir, item: null, progress: 0, turn: 0 }),
  processor: dir => ({ kind: "processor", dir, recipe: "iron-plate", stock: {}, crafting: false, progress: 0, output: null }),
  beacon: dir => ({ kind: "beacon", dir }),
};

export function canPlace(run: Run, kind: BuildingKind, tile: Tile) {
  const index = indexOf(run, tile);
  if (index < 0 || onHub(run, tile) || run.buildings[index]) return false;
  return kind !== "extractor" || run.veins[index] !== null;
}

export function place(run: Run, kind: BuildingKind, tile: Tile, dir: Dir) {
  if (!canPlace(run, kind, tile)) return false;
  run.buildings[indexOf(run, tile)] = create[kind](dir);
  run.stepOrder = null;
  return true;
}

export function rotate(run: Run, tile: Tile) {
  const building = buildingAt(run, tile);
  if (!building) return false;
  building.dir = turned(building.dir, 1);
  run.stepOrder = null;
  return true;
}

export function demolish(run: Run, tile: Tile) {
  const index = indexOf(run, tile);
  if (!run.buildings[index]) return false;
  run.buildings[index] = null;
  run.stepOrder = null;
  return true;
}

/**
 * Lays Belts tile by tile from one drag sample to the next, across first and then down.
 * Each tile the drag leaves turns to face the tile it enters, which is what makes corners.
 */
export function paintBelt(run: Run, from: Tile, to: Tile) {
  let tile = from;
  while (tile.x !== to.x || tile.y !== to.y) {
    const dir: Dir = tile.x !== to.x ? (to.x > tile.x ? "east" : "west") : to.y > tile.y ? "south" : "north";
    const next = { x: tile.x + vectors[dir].x, y: tile.y + vectors[dir].y };
    for (const laid of [tile, next]) {
      const building = buildingAt(run, laid);
      if (building?.kind === "belt") building.dir = dir;
      else place(run, "belt", laid, dir);
    }
    tile = next;
  }
  run.stepOrder = null;
}

/** The sides a building pushes items out of. A Splitter lists them clockwise from its left. */
export function outputs(building: Building) {
  if (building.kind === "beacon") return [];
  return building.kind === "splitter" ? [3, 0, 1].map(turns => turned(building.dir, turns)) : [building.dir];
}

/** Downstream buildings step first, so a full run of Belts advances together like a train. */
function computeStepOrder(run: Run) {
  const order: number[] = [];
  const seen = new Set<number>();
  function visit(index: number) {
    const building = run.buildings[index];
    if (!building || seen.has(index)) return;
    seen.add(index);
    for (const dir of outputs(building)) visit(neighbor(run, index, dir));
    order.push(index);
  }
  run.buildings.forEach((_, index) => visit(index));
  return order;
}

/** Hands an item to whatever lies `dir` of the tile and reports whether it was taken. */
function offer(run: Run, from: number, dir: Dir, item: Item) {
  const to = neighbor(run, from, dir);
  if (to < 0) return false;
  if (onHub(run, tileAt(run, to))) {
    const count = run.delivered[item] = (run.delivered[item] ?? 0) + 1;
    if (item === contract.item && count >= contract.quota) run.status = "complete";
    return true;
  }
  const target = run.buildings[to];
  // Nothing enters a building through the face it pushes out of.
  if (!target || target.dir === opposite(dir)) return false;
  switch (target.kind) {
    case "belt":
      if (target.item) return false;
      Object.assign(target, { item, progress: 0, entered: dir });
      return true;
    case "splitter":
      // A Splitter takes items through its back only.
      if (target.item || target.dir !== dir) return false;
      Object.assign(target, { item, progress: 0 });
      return true;
    case "processor": {
      const needed = recipes[target.recipe].inputs[item];
      const held = target.stock[item] ?? 0;
      if (!needed || held >= needed * stockedCrafts) return false;
      target.stock[item] = held + 1;
      return true;
    }
    default:
      return false;
  }
}

function stepProcessor(run: Run, index: number, processor: Processor) {
  const recipe = recipes[processor.recipe];
  const inputs = Object.entries(recipe.inputs) as [Item, number][];
  if (!processor.crafting && inputs.every(([item, count]) => (processor.stock[item] ?? 0) >= count)) {
    for (const [item, count] of inputs) processor.stock[item]! -= count;
    processor.crafting = true;
    processor.progress = 0;
  }
  if (processor.crafting && processor.progress < recipe.ticks) processor.progress++;
  if (processor.crafting && processor.progress >= recipe.ticks && !processor.output) {
    processor.crafting = false;
    processor.output = recipe.output;
  }
  if (processor.output && offer(run, index, processor.dir, processor.output)) processor.output = null;
}

export function step(run: Run) {
  if (run.status !== "running") return;
  run.tick++;
  run.stepOrder ??= computeStepOrder(run);
  for (const index of run.stepOrder) {
    if (run.status !== "running") return;
    const building = run.buildings[index]!;
    switch (building.kind) {
      case "extractor": {
        const vein = run.veins[index]!;
        if (!building.output && vein.amount > 0 && ++building.progress >= extractTicks) {
          vein.amount--;
          building.progress = 0;
          building.output = vein.ore;
        }
        if (building.output && offer(run, index, building.dir, building.output)) building.output = null;
        break;
      }
      case "belt":
        if (!building.item) break;
        if (building.progress < beltTicks) building.progress++;
        if (building.progress >= beltTicks && offer(run, index, building.dir, building.item)) building.item = null;
        break;
      case "splitter": {
        if (!building.item) break;
        if (building.progress < beltTicks) building.progress++;
        if (building.progress < beltTicks) break;
        const sides = outputs(building);
        for (let i = 0; i < sides.length; i++) {
          const side = (building.turn + i) % sides.length;
          if (!offer(run, index, sides[side], building.item)) continue;
          building.item = null;
          building.turn = (side + 1) % sides.length;
          break;
        }
        break;
      }
      case "processor":
        stepProcessor(run, index, building);
        break;
      case "beacon":
        break;
    }
  }
}
