import { createRandom } from "../kit/seed";
import {
  beatSteps, boardSize, campfireTile, columnOf, fullCampfire, fullDaylight, harvests, middle, nightCount, nights,
  raiderKinds, raiders, rowOf, scoring, structures, terrainDeck, tileAt, type RaiderKind, type Resource,
  type StructureKind, type Terrain,
} from "./rules";

export { campfireTile };

export type Phase = "Daylight" | "Nightfall" | "Victory" | "Defeat";

export interface Structure {
  kind: StructureKind;
  health: number;
}

export interface Tile {
  terrain: Terrain;
  /** False while the tile is still in the Fog. */
  revealed: boolean;
  structure: Structure | null;
}

/** One group of raiders on its attack vector. */
export interface Raid {
  kind: RaiderKind;
  /** The tiles it marches, from its landing on the shore to the Campfire. */
  path: number[];
  /** Its place on the path, or -1 while it is still offshore. */
  step: number;
  /** Raiders left in the group. */
  count: number;
}

/** What a command or a Night tick did, for the status line, the board's effects and the sound cues. */
export type IslandEvent =
  | { type: "explore"; tile: number; terrain: Terrain }
  | { type: "harvest"; tile: number; resource: Resource; amount: number }
  /** `cleared` lists the Fog tiles a Brazier's light lifted. */
  | { type: "build"; tile: number; structure: StructureKind; cleared: number[] }
  | { type: "nightfall" }
  /** A raid hits the structure in its way. */
  | { type: "strike"; raid: number; tile: number; structure: StructureKind; broke: boolean }
  /** A Watchtower looses at the raid on `tile`. Armor can turn the whole volley, routing none. */
  | { type: "volley"; watchtower: number; raid: number; tile: number; routed: number; lit: boolean }
  /** A raid's survivors reach the Campfire. */
  | { type: "breach"; raid: number; damage: number }
  | { type: "dawn" };

/** How a finished Run scored. */
export interface RunResult {
  relics: number;
  nightsSurvived: number;
  /** Structures still standing at the end. */
  structures: number;
  score: number;
}

/** The Daylight tool in hand: Explore / Gather, or the structure to build. */
export type Tool = "Gather" | StructureKind;
export type TileAction = "Explore" | "Harvest" | "Build";

export interface Island {
  seed: string;
  phase: Phase;
  /** The Night this Daylight prepares for, or the Night being fought: 1 to 5. */
  night: number;
  /** Daylight actions left today. */
  daylight: number;
  /** Campfire health. */
  campfire: number;
  stock: Record<Resource, number>;
  tiles: Tile[];
  /** Each raider archetype's attack vectors, in the order the Nights open them. */
  vectors: Record<RaiderKind, number[][]>;
  /** Tonight's raids. They wait offshore through Daylight, which is what the board telegraphs. */
  raids: Raid[];
  /** Nightfall's beat: the fixed steps counted since it began or since its latest Night tick. */
  beat: number;
  nightsSurvived: number;
  /** What the latest command or Night tick did. */
  events: IslandEvent[];
  /** Set once the Run ends in Victory or Defeat. */
  result: RunResult | null;
}

/** One value for each raider archetype in `raiders`, so a new row needs no change here. */
const perRaider = <Value>(value: (kind: RaiderKind) => Value) =>
  Object.fromEntries(raiderKinds.map(kind => [kind, value(kind)])) as Record<RaiderKind, Value>;

/** The tiles a tile shares an edge with. */
export function neighbors(tile: number) {
  const row = rowOf(tile);
  const column = columnOf(tile);
  const around: number[] = [];
  if (row > 0) around.push(tile - boardSize);
  if (column > 0) around.push(tile - 1);
  if (column < boardSize - 1) around.push(tile + 1);
  if (row < boardSize - 1) around.push(tile + boardSize);
  return around;
}

/** The tiles within `reach` of a tile in every direction, diagonals included, without the tile itself. */
export function tilesAround(tile: number, reach: number) {
  const around: number[] = [];
  for (let row = rowOf(tile) - reach; row <= rowOf(tile) + reach; row++) {
    for (let column = columnOf(tile) - reach; column <= columnOf(tile) + reach; column++) {
      const inside = row >= 0 && row < boardSize && column >= 0 && column < boardSize;
      if (inside && tileAt(row, column) !== tile) around.push(tileAt(row, column));
    }
  }
  return around;
}

/** An attack vector: the walk from a shore tile to the Campfire. */
function vectorFrom(entry: number) {
  const path = [entry];
  let row = rowOf(entry);
  let column = columnOf(entry);
  let sidestepped = false;
  while (row !== middle || column !== middle) {
    const rows = Math.abs(middle - row);
    const columns = Math.abs(middle - column);
    // Close the longer gap first and zigzag while the gaps are equal.
    sidestepped = columns > rows || (columns === rows && !sidestepped);
    if (sidestepped) column += Math.sign(middle - column);
    else row += Math.sign(middle - row);
    path.push(tileAt(row, column));
  }
  return path;
}

function planRaids(vectors: Island["vectors"], night: number): Raid[] {
  const used = perRaider(() => 0);
  return nights[night - 1].map(({ kind, count }) => ({ kind, path: vectors[kind][used[kind]++], step: -1, count }));
}

export function createIsland(seed: string): Island {
  const random = createRandom(seed);
  const beside = neighbors(campfireTile);
  const starting = random.shuffle<Terrain>(["Meadow", "Forest", "Quarry", "Relic Shrine"]);
  const tiles = Array.from({ length: boardSize ** 2 }, (_, tile): Tile => {
    if (tile === campfireTile) return { terrain: "Campfire", revealed: true, structure: null };
    const start = beside.indexOf(tile);
    if (start >= 0) return { terrain: starting[start], revealed: true, structure: null };
    return { terrain: random.pick(terrainDeck), revealed: false, structure: null };
  });

  const last = boardSize - 1;
  const shore = tiles.flatMap((_, tile) =>
    [rowOf(tile), columnOf(tile)].some(line => line === 0 || line === last) ? [tile] : []);
  // Rams land mid-shore and march straight in. Skirmishers land anywhere else and zigzag.
  const landingOf = (tile: number) => rowOf(tile) === middle || columnOf(tile) === middle ? "mid-shore" : "off-center";
  const vectors = perRaider(kind =>
    random.shuffle(shore.filter(tile => landingOf(tile) === raiders[kind].landing)).map(vectorFrom));

  return {
    seed,
    phase: "Daylight",
    night: 1,
    daylight: fullDaylight,
    campfire: fullCampfire,
    stock: { Wood: 0, Stone: 0, Relics: 0 },
    tiles,
    vectors,
    raids: planRaids(vectors, 1),
    beat: 0,
    nightsSurvived: 0,
    events: [],
    result: null,
  };
}

export function canAfford({ stock }: Island, kind: StructureKind) {
  const { cost } = structures[kind];
  return stock.Wood >= cost.Wood && stock.Stone >= cost.Stone;
}

/** The volley bonus a tile draws from the Braziers whose light reaches it. Braziers do not stack. */
function empowerment(tiles: Tile[], tile: number) {
  let bonus = 0;
  tiles.forEach(({ structure }, source) => {
    if (!structure) return;
    const { aura, empower } = structures[structure.kind];
    if (empower > bonus && tilesAround(source, aura).includes(tile)) bonus = empower;
  });
  return bonus;
}

/** Whether a Watchtower stands in a Brazier's light, which strengthens its volley. */
export function isLit({ tiles }: Pick<Island, "tiles">, tile: number) {
  const { structure } = tiles[tile];
  return !!structure && structures[structure.kind].range > 0 && empowerment(tiles, tile) > 0;
}

/** Raiders one volley from the structure on a tile routs before armor, with any Brazier's light on it. */
export function volleyStrength({ tiles }: Pick<Island, "tiles">, tile: number) {
  const { structure } = tiles[tile];
  return structure ? structures[structure.kind].volley + empowerment(tiles, tile) : 0;
}

/** What the tool would do to a tile right now, or null when it would do nothing. */
export function tileAction(island: Island, tile: number, tool: Tool): TileAction | null {
  const target = island.tiles[tile];
  if (island.phase !== "Daylight" || !target || target.structure) return null;
  if (tool === "Gather") {
    if (target.revealed) return harvests[target.terrain] ? "Harvest" : null;
    return neighbors(tile).some(beside => island.tiles[beside].revealed) ? "Explore" : null;
  }
  return target.revealed && target.terrain === "Meadow" && canAfford(island, tool) ? "Build" : null;
}

/** Spends one Daylight action on a tile. A tile the tool cannot act on returns the same island. */
export function act(island: Island, tile: number, tool: Tool): Island {
  const action = tileAction(island, tile, tool);
  if (!action) return island;

  const tiles = [...island.tiles];
  const target = { ...tiles[tile] };
  tiles[tile] = target;
  const stock = { ...island.stock };
  let event: IslandEvent;
  if (tool !== "Gather") {
    const { cost, health, aura } = structures[tool];
    stock.Wood -= cost.Wood;
    stock.Stone -= cost.Stone;
    target.structure = { kind: tool, health };
    const cleared = tilesAround(tile, aura).filter(lit => !tiles[lit].revealed);
    for (const lit of cleared) tiles[lit] = { ...tiles[lit], revealed: true };
    event = { type: "build", tile, structure: tool, cleared };
  } else if (action === "Explore") {
    target.revealed = true;
    event = { type: "explore", tile, terrain: target.terrain };
  } else {
    const { resource, amount } = harvests[target.terrain]!;
    stock[resource] += amount;
    target.terrain = "Meadow";
    event = { type: "harvest", tile, resource, amount };
  }

  const next = { ...island, tiles, stock, daylight: island.daylight - 1, events: [event] };
  return next.daylight ? next : { ...endDay(next), events: [event, { type: "nightfall" }] };
}

export function endDay(island: Island): Island {
  if (island.phase !== "Daylight") return island;
  return { ...island, phase: "Nightfall", daylight: 0, events: [{ type: "nightfall" }] };
}

/** Tiles walked between two tiles, never diagonally. */
export function walk(from: number, to: number) {
  return Math.abs(rowOf(from) - rowOf(to)) + Math.abs(columnOf(from) - columnOf(to));
}

/** The tile a raid stands on, or null while it is offshore. */
export const raidTile = ({ path, step }: Raid) => step < 0 ? null : path[step];
const stepsLeft = ({ path, step }: Raid) => path.length - 1 - step;

/** Lands a raid, or marches it until its speed is spent, a structure bars the way or it reaches the Campfire. */
function advance(raid: Raid, index: number, tiles: Tile[], events: IslandEvent[]): Raid {
  const { speed, strike } = raiders[raid.kind];
  // Landing takes the whole tick, however fast the raiders are.
  const moves = raid.step < 0 ? 1 : speed;
  let { step } = raid;
  for (let move = 0; move < moves && step < raid.path.length - 1; move++) {
    const ahead = raid.path[step + 1];
    const barrier = tiles[ahead].structure;
    if (barrier) {
      const health = barrier.health - strike;
      const broke = health <= 0;
      tiles[ahead] = { ...tiles[ahead], structure: broke ? null : { ...barrier, health } };
      events.push({ type: "strike", raid: index, tile: ahead, structure: barrier.kind, broke });
      break;
    }
    step++;
  }
  return { ...raid, step };
}

/** Each Watchtower looses one volley, at the raid nearest the Campfire among those it can see and wound. */
function volley(raids: Raid[], tiles: Tile[], events: IslandEvent[]) {
  tiles.forEach(({ structure }, watchtower) => {
    if (!structure) return;
    const { range } = structures[structure.kind];
    if (!range) return;
    const strength = volleyStrength({ tiles }, watchtower);
    const wound = (raid: Raid) => Math.max(0, strength - raiders[raid.kind].armor);
    let target = -1;
    raids.forEach((raid, index) => {
      const tile = raidTile(raid);
      if (!raid.count || tile === null || !tiles[tile].revealed || walk(watchtower, tile) > range) return;
      const best = raids[target];
      const better = !best
        || Math.sign(wound(raid)) > Math.sign(wound(best))
        || (Math.sign(wound(raid)) === Math.sign(wound(best)) && stepsLeft(raid) < stepsLeft(best));
      if (better) target = index;
    });
    if (target < 0) return;
    const raid = raids[target];
    const routed = Math.min(raid.count, wound(raid));
    raids[target] = { ...raid, count: raid.count - routed };
    const lit = isLit({ tiles }, watchtower);
    events.push({ type: "volley", watchtower, raid: target, tile: raidTile(raid)!, routed, lit });
  });
}

/**
 * One fixed `1/60` step of the Run. Daylight waits on the player, so only Nightfall moves: it counts its
 * beat and resolves a Night tick on every `beatSteps`th step. A step that resolves one leaves `beat` at 0.
 */
export function step(island: Island): Island {
  if (island.phase !== "Nightfall") return island;
  const beat = island.beat + 1;
  return beat < beatSteps ? { ...island, beat } : tickNight(island);
}

/**
 * One Night tick: every raid lands or marches, every Watchtower volleys, then the survivors standing on
 * the Campfire burn it down by 1 each. The beat starts over.
 */
export function tickNight(island: Island): Island {
  if (island.phase !== "Nightfall") return island;
  return { ...resolveTick(island), beat: 0 };
}

/** The tick itself, or the close of a Night with nothing left to resolve. */
function resolveTick(island: Island): Island {
  if (!island.campfire || !island.raids.some(raid => raid.count)) return endNight(island);
  const tiles = [...island.tiles];
  const events: IslandEvent[] = [];
  const raids = island.raids.map((raid, index) => raid.count ? advance(raid, index, tiles, events) : raid);
  volley(raids, tiles, events);

  let campfire = island.campfire;
  raids.forEach((raid, index) => {
    if (!raid.count || stepsLeft(raid) > 0) return;
    campfire = Math.max(0, campfire - raid.count);
    events.push({ type: "breach", raid: index, damage: raid.count });
    raids[index] = { ...raid, count: 0 };
  });
  return { ...island, tiles, raids, campfire, events };
}

/** Closes a Night with no raiders left or no Campfire: the next Daylight, or the end of the Run. */
function endNight(island: Island): Island {
  const survived = island.campfire > 0;
  const nightsSurvived = island.nightsSurvived + Number(survived);
  if (survived && island.night < nightCount) {
    const night = island.night + 1;
    return {
      ...island, phase: "Daylight", night, nightsSurvived, daylight: fullDaylight,
      raids: planRaids(island.vectors, night), events: [{ type: "dawn" }],
    };
  }
  const relics = island.stock.Relics;
  const standing = island.tiles.filter(tile => tile.structure).length;
  const score = relics * scoring.relic + nightsSurvived * scoring.night + standing * scoring.structure
    + (survived ? scoring.victory : 0);
  return {
    ...island, phase: survived ? "Victory" : "Defeat", nightsSurvived, events: [],
    result: { relics, nightsSurvived, structures: standing, score },
  };
}
