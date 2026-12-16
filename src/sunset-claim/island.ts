import { isRemix } from "../kit/remix";
import { createRandom } from "../kit/seed";
import {
  beatSteps, boardSize, boonNames, campfireTile, columnOf, dawnBoons, draftSize, fullCampfire, fullDaylight, harvests,
  middle, nightCount, nights, raiderKinds, raiders, rowOf, scoring, structures, terrainDeck, tileAt, type Boon,
  type BoonRule, type RaiderKind, type Resource, type StructureKind, type StructureRule, type StructureStat,
  type Terrain,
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
  /** A structure raiders broke returns its cost. */
  | { type: "salvage"; tile: number; structure: StructureKind }
  /** A Brazier's embers fall on the raid on `tile`. */
  | { type: "embers"; raid: number; tile: number; routed: number }
  /** A raid's survivors reach the Campfire. */
  | { type: "breach"; raid: number; damage: number }
  | { type: "dawn" }
  | { type: "draft"; boon: Boon };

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
  /** The Dawn Boons drafted so far, in the order they were drafted. */
  boons: Boon[];
  /** The Dawn Boons on offer after a Night survived, until one is drafted. Daylight waits on the draft. */
  offer: Boon[] | null;
  /** What the latest command or Night tick did. */
  events: IslandEvent[];
  /** Set once the Run ends in Victory or Defeat. */
  result: RunResult | null;
}

/** Whether the player can act: in Daylight, once the day's Dawn Boon is drafted. */
export const dayIsOpen = ({ phase, offer }: Pick<Island, "phase" | "offer">) => phase === "Daylight" && !offer;

/** Whether night lies on the island: through Nightfall, and for good once the Campfire is out. */
export const isDark = ({ phase }: Pick<Island, "phase">) => phase === "Nightfall" || phase === "Defeat";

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

/**
 * The Dawn Boons on offer after a Night survived. Each draft draws from its own stream, so the same Seed, Night
 * and Dawn Boons held always deal the same offer, however the island was dealt and the Nights were fought.
 */
function dealBoons(seed: string, night: number, held: readonly Boon[]) {
  const unheld = boonNames.filter(boon => !held.includes(boon));
  return createRandom(JSON.stringify([seed, "Dawn Boon", night])).shuffle(unheld).slice(0, draftSize);
}

function planRaids(vectors: Island["vectors"], night: number, seed: string): Raid[] {
  const used = perRaider(() => 0);
  return nights[night - 1].map(({ kind, count }) => ({ kind, path: vectors[kind][used[kind]++], step: -1, count: count + Number(night > 1 && isRemix(seed)) }));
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
    raids: planRaids(vectors, 1, seed),
    beat: 0,
    nightsSurvived: 0,
    boons: [],
    offer: null,
    events: [],
    result: null,
  };
}

/** The Dawn Boons a rule is read through. */
type Drafted = Pick<Island, "boons">;

/** What the Run's Dawn Boons add in all to an amount each of them may raise. */
const boonTotal = ({ boons }: Drafted, amount: (boon: BoonRule) => number | undefined) =>
  boons.reduce((total, boon) => total + (amount(dawnBoons[boon]) ?? 0), 0);

/** Daylight actions in one of the Run's days. */
export const daylightLimit = (island: Drafted) => fullDaylight + boonTotal(island, boon => boon.daylight);
/** The most health the Run's Campfire holds. */
export const campfireLimit = (island: Drafted) => fullCampfire + boonTotal(island, boon => boon.campfire);

/** A structure's row as the Run's Dawn Boons leave it. */
export function structureRule({ boons }: Drafted, kind: StructureKind): StructureRule {
  const rule = { ...structures[kind] };
  for (const boon of boons) {
    const added = dawnBoons[boon].structures?.[kind] ?? {};
    for (const stat of Object.keys(added) as StructureStat[]) rule[stat] += added[stat]!;
  }
  return rule;
}

/** What a terrain yields to one harvest in this Run, or undefined when it yields nothing. */
export function harvestOf(island: Drafted, terrain: Terrain) {
  const harvest = harvests[terrain];
  if (!harvest) return undefined;
  return { ...harvest, amount: harvest.amount + boonTotal(island, boon => boon.harvest?.[harvest.resource]) };
}

export function canAfford({ stock }: Island, kind: StructureKind) {
  const { cost } = structures[kind];
  return stock.Wood >= cost.Wood && stock.Stone >= cost.Stone;
}

/** The standing structures, and the Dawn Boons their rows are read through. */
type Board = Pick<Island, "tiles" | "boons">;

/**
 * What a tile draws from the Braziers whose light reaches it: the volley bonus for a Watchtower there, or the
 * splash of embers on a raid there. Braziers do not stack, so the strongest one counts.
 */
function lightOn(board: Board, tile: number, stat: "empower" | "splash") {
  let strongest = 0;
  board.tiles.forEach(({ structure }, source) => {
    if (!structure) return;
    const rule = structureRule(board, structure.kind);
    if (rule[stat] > strongest && tilesAround(source, rule.aura).includes(tile)) strongest = rule[stat];
  });
  return strongest;
}

/** Whether a Watchtower stands in a Brazier's light, which strengthens its volley. */
export function isLit(board: Board, tile: number) {
  const { structure } = board.tiles[tile];
  return !!structure && structureRule(board, structure.kind).range > 0 && lightOn(board, tile, "empower") > 0;
}

/** Raiders one volley from the structure on a tile routs before armor, with any Brazier's light on it. */
export function volleyStrength(board: Board, tile: number) {
  const { structure } = board.tiles[tile];
  return structure ? structureRule(board, structure.kind).volley + lightOn(board, tile, "empower") : 0;
}

/** What the tool would do to a tile right now, or null when it would do nothing. */
export function tileAction(island: Island, tile: number, tool: Tool): TileAction | null {
  const target = island.tiles[tile];
  if (!dayIsOpen(island) || !target || target.structure) return null;
  if (tool === "Gather") {
    if (target.revealed) return harvestOf(island, target.terrain) ? "Harvest" : null;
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
    // No Dawn Boon changes a cost, so a cost is always read from the table.
    const { cost } = structures[tool];
    const { health, aura } = structureRule(island, tool);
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
    const { resource, amount } = harvestOf(island, target.terrain)!;
    stock[resource] += amount;
    target.terrain = "Meadow";
    event = { type: "harvest", tile, resource, amount };
  }

  const refill = isRemix(island.seed) && event.type === "harvest" && event.resource === "Relics";
  const daylight = refill ? daylightLimit(island) : island.daylight - 1;
  const next = { ...island, tiles, stock, daylight, events: [event] };
  return next.daylight ? next : { ...endDay(next), events: [event, { type: "nightfall" }] };
}

/** Drafts one of the Dawn Boons on offer, which opens the day. Any other Dawn Boon returns the same island. */
export function draftBoon(island: Island, boon: Boon): Island {
  if (!island.offer?.includes(boon)) return island;
  const boons = [...island.boons, boon];
  const { campfire = 0, structures: raised = {} } = dawnBoons[boon];
  // The health it adds reaches the Campfire and the structures already standing.
  const tiles = island.tiles.map(tile => {
    const { structure } = tile;
    const health = structure ? raised[structure.kind]?.health : undefined;
    return structure && health ? { ...tile, structure: { ...structure, health: structure.health + health } } : tile;
  });
  return {
    ...island, boons, offer: null, tiles, campfire: island.campfire + campfire, daylight: daylightLimit({ boons }),
    events: [{ type: "draft", boon }],
  };
}

export function endDay(island: Island): Island {
  if (!dayIsOpen(island)) return island;
  return { ...island, phase: "Nightfall", daylight: 0, events: [{ type: "nightfall" }] };
}

/** Resolve the visible raid on a copy, using the same march, volley and breach rules as Nightfall. */
export function campfireAtDawn(island: Island): number {
  let preview = endDay(island);
  while (preview.phase === "Nightfall") preview = tickNight(preview);
  return preview.campfire;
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

/** Returns to the stock the cost of every structure this tick's strikes broke. */
function salvage(stock: Island["stock"], events: IslandEvent[]) {
  for (const event of [...events]) {
    if (event.type !== "strike" || !event.broke) continue;
    const { cost } = structures[event.structure];
    stock.Wood += cost.Wood;
    stock.Stone += cost.Stone;
    events.push({ type: "salvage", tile: event.tile, structure: event.structure });
  }
}

/** Raiders of a raid that a volley or a splash of some strength routs, once armor has turned its share. */
const routedBy = (strength: number, raid: Raid) => Math.max(0, strength - raiders[raid.kind].armor);

/** Embers fall on every raid that stands in a Brazier's light. Armor that turns them all leaves no event. */
function scatterEmbers(raids: Raid[], board: Board, events: IslandEvent[]) {
  raids.forEach((raid, index) => {
    const tile = raidTile(raid);
    if (!raid.count || tile === null) return;
    const routed = Math.min(raid.count, routedBy(lightOn(board, tile, "splash"), raid));
    if (!routed) return;
    raids[index] = { ...raid, count: raid.count - routed };
    events.push({ type: "embers", raid: index, tile, routed });
  });
}

/** Each Watchtower looses one volley, at the raid nearest the Campfire among those it can see and wound. */
function volley(raids: Raid[], board: Board, events: IslandEvent[]) {
  const { tiles } = board;
  tiles.forEach(({ structure }, watchtower) => {
    if (!structure) return;
    const { range } = structureRule(board, structure.kind);
    if (!range) return;
    const strength = volleyStrength(board, watchtower);
    let target = -1;
    raids.forEach((raid, index) => {
      const tile = raidTile(raid);
      if (!raid.count || tile === null || !tiles[tile].revealed || walk(watchtower, tile) > range) return;
      const best = raids[target];
      const better = !best
        || Math.sign(routedBy(strength, raid)) > Math.sign(routedBy(strength, best))
        || (Math.sign(routedBy(strength, raid)) === Math.sign(routedBy(strength, best))
          && stepsLeft(raid) < stepsLeft(best));
      if (better) target = index;
    });
    if (target < 0) return;
    const raid = raids[target];
    const routed = Math.min(raid.count, routedBy(strength, raid));
    raids[target] = { ...raid, count: raid.count - routed };
    const lit = isLit(board, watchtower);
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
 * One Night tick: every raid lands or marches, embers fall and every Watchtower volleys, then the survivors
 * standing on the Campfire burn it down by 1 each. The beat starts over.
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
  const stock = { ...island.stock };
  if (island.boons.some(boon => dawnBoons[boon].salvage)) salvage(stock, events);
  const board = { tiles, boons: island.boons };
  // Embers first, so no Watchtower spends its volley on raiders the embers rout.
  scatterEmbers(raids, board, events);
  volley(raids, board, events);

  let campfire = island.campfire;
  raids.forEach((raid, index) => {
    if (!raid.count || stepsLeft(raid) > 0) return;
    campfire = Math.max(0, campfire - raid.count);
    events.push({ type: "breach", raid: index, damage: raid.count });
    raids[index] = { ...raid, count: 0 };
  });
  return { ...island, tiles, raids, stock, campfire, events };
}

/** Closes a Night with no raiders left or no Campfire: the next Daylight, or the end of the Run. */
function endNight(island: Island): Island {
  const survived = island.campfire > 0;
  const nightsSurvived = island.nightsSurvived + Number(survived);
  if (survived && island.night < nightCount) {
    const night = island.night + 1;
    return {
      ...island, phase: "Daylight", night, nightsSurvived, daylight: daylightLimit(island),
      raids: planRaids(island.vectors, night, island.seed), offer: dealBoons(island.seed, island.night, island.boons),
      events: [{ type: "dawn" }],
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
