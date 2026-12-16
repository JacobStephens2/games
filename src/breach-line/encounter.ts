import { createRandom } from "../kit/seed";
import { bonusOf, type Bonus, type PerkId } from "./perks";

export const boardSize = 8;
export const fullGridIntegrity = 6;
export const turnLimit = 6;
export const coverHp = 2;
const burnDamage = 1;
const bumpDamage = 1;
const bashDamage = 1;
const shotDamage = 2;
const strikeDamage = 2;
const highGroundBonus = 1;
const swapRange = 3;
const pullRange = 3;
const deployRange = 2;
const startingCoverCharges = 2;
const standardSwarmSize = 4;

export interface Tile { x: number; y: number }
export type Direction = "north" | "east" | "south" | "west";

export interface Terrain {
  high: boolean;
  hazard: "pit" | "fire" | null;
  /** Remaining Cover HP. Zero means no Cover stands here. */
  cover: number;
  relay: boolean;
}

export type AbilityId = "bash" | "shot" | "swap" | "pull" | "cover";

interface Stats { name: string; hp: number; move: number }

export const squadRoles = {
  vanguard: { name: "Vanguard", hp: 5, move: 4, abilities: ["bash"] },
  marksman: { name: "Marksman", hp: 3, move: 3, abilities: ["shot"] },
  tactician: { name: "Tactician", hp: 3, move: 4, abilities: ["swap", "pull", "cover"] },
} as const satisfies Record<string, Stats & { abilities: readonly AbilityId[] }>;
export type SquadRole = keyof typeof squadRoles;
export const squadRoleIds = Object.keys(squadRoles) as SquadRole[];

export type AttackId = "strike" | "slam" | "spit";

/** Each swarm archetype has one attack and leans toward the squad or the Relay Nodes. */
export const swarmRoles = {
  skitter: { name: "Skitter", hp: 2, move: 3, attack: "strike", hunts: "squad" },
  ram: { name: "Ram", hp: 3, move: 2, attack: "slam", hunts: "relays" },
  spitter: { name: "Spitter", hp: 2, move: 2, attack: "spit", hunts: "relays" },
} as const satisfies Record<string, Stats & { attack: AttackId; hunts: "squad" | "relays" }>;
export type SwarmRole = keyof typeof swarmRoles;

interface Piece extends Tile { hp: number }
/** There is one squad unit per role, so its role is its id. */
export interface SquadUnit extends Piece {
  id: SquadRole;
  side: "squad";
  role: SquadRole;
  moved: boolean;
  acted: boolean;
}
export interface SwarmUnit extends Piece { id: string; side: "swarm"; role: SwarmRole; intent: Direction }
export type Unit = SquadUnit | SwarmUnit;
export type UnitName = (typeof squadRoles)[SquadRole]["name"] | (typeof swarmRoles)[SwarmRole]["name"];

export type Outcome = "routed" | "held" | "grid-lost" | "squad-lost";
/** An Encounter is won by routing the swarm or by holding the line through the last turn. */
export const isWon = (outcome: Outcome) => outcome === "routed" || outcome === "held";

type HitCause = "attack" | "bump" | "fire";
/** A unit shoved or dragged. Blocked, it stays on `from` and bumps whatever holds `to`. */
interface Shove { unit: UnitName; from: Tile; to: Tile; blocked: boolean }
/** What one command did, in order. Units, Cover and Relay Nodes go by their glossary names. */
export type EncounterEvent =
  | { type: "hit"; at: Tile; target: UnitName | "Cover" | "Relay Node"; amount: number; cause: HitCause }
  | { type: "move"; unit: UnitName; from: Tile; to: Tile }
  | ({ type: "push" } & Shove)
  | ({ type: "pull" } & Shove)
  | { type: "down"; id: Unit["id"]; unit: UnitName; at: Tile; cause: "damage" | "pit" }
  | { type: "deploy"; at: Tile };

/** Whether an event is a unit being pushed or pulled, blocked or not. */
export const isShove = (event: EncounterEvent): event is Extract<EncounterEvent, Shove> =>
  event.type === "push" || event.type === "pull";

export interface Encounter {
  turn: number;
  gridIntegrity: number;
  /** The Perks the squad fights with. */
  perks: PerkId[];
  /** Row-major, `boardSize` tiles per row. Read it through `terrainAt`. */
  board: Terrain[];
  units: Unit[];
  coverCharges: number;
  outcome: Outcome | null;
  /** What the command that produced this Encounter did. */
  events: EncounterEvent[];
  /** The Encounter before the latest move, until an ability or End Turn commits it. */
  undo: Encounter | null;
}

const steps: Record<Direction, Tile> = {
  north: { x: 0, y: -1 }, east: { x: 1, y: 0 }, south: { x: 0, y: 1 }, west: { x: -1, y: 0 },
};
const directions = Object.keys(steps) as Direction[];

const tiles = Array.from({ length: boardSize ** 2 }, (_, i): Tile => (
  { x: i % boardSize, y: Math.floor(i / boardSize) }
));
const index = ({ x, y }: Tile) => y * boardSize + x;
const tileOf = ({ x, y }: Tile): Tile => ({ x, y });
export const distance = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const onBoard = ({ x, y }: Tile) => x >= 0 && x < boardSize && y >= 0 && y < boardSize;
const step = (from: Tile, direction: Direction): Tile => (
  { x: from.x + steps[direction].x, y: from.y + steps[direction].y }
);

export const sameTile = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;
export const terrainAt = (encounter: Encounter, tile: Tile) => encounter.board[index(tile)];
export const unitAt = (encounter: Encounter, tile: Tile) => encounter.units.find(unit => sameTile(unit, tile));
/** A unit's row in the squad or swarm table: its name, full HP, move and what it attacks with. */
export function statsOf(unit: SquadUnit): (typeof squadRoles)[SquadRole];
export function statsOf(unit: SwarmUnit): (typeof swarmRoles)[SwarmRole];
export function statsOf(unit: Unit): (typeof squadRoles)[SquadRole] | (typeof swarmRoles)[SwarmRole];
export function statsOf(unit: Unit) {
  return unit.side === "squad" ? squadRoles[unit.role] : swarmRoles[unit.role];
}
export const nameOf = (unit: Unit): UnitName => statsOf(unit).name;

/** What the squad's Perks add to one stat. */
const perkBonus = (encounter: Encounter, stat: keyof Bonus) => bonusOf(encounter.perks, stat);
/** Perks are the squad's alone: a swarm unit keeps the stats in its table. */
const squadBonus = (encounter: Encounter, unit: Unit, stat: keyof Bonus) =>
  unit.side === "squad" ? perkBonus(encounter, stat) : 0;
export const fullHp = (encounter: Encounter, unit: Unit) => statsOf(unit).hp + squadBonus(encounter, unit, "hp");

/** Units, Cover and Relay Nodes stop movement, pushes and shots. */
function isSolid(encounter: Encounter, tile: Tile) {
  const terrain = terrainAt(encounter, tile);
  return terrain.cover > 0 || terrain.relay || unitAt(encounter, tile) !== undefined;
}

function reach(encounter: Encounter, unit: Unit): Tile[] {
  const move = statsOf(unit).move + squadBonus(encounter, unit, "move");
  const costs = new Map([[index(unit), 0]]);
  const frontier = [tileOf(unit)];
  // Climbing costs double, so a tile can be reached again more cheaply: relax it and revisit.
  for (const from of frontier) {
    for (const direction of directions) {
      const to = step(from, direction);
      if (!onBoard(to) || isSolid(encounter, to)) continue;
      const terrain = terrainAt(encounter, to);
      // Nobody walks into a pit, and the swarm will not walk into fire.
      if (terrain.hazard === "pit" || (terrain.hazard === "fire" && unit.side === "swarm")) continue;
      const cost = costs.get(index(from))! + (terrain.high && !terrainAt(encounter, from).high ? 2 : 1);
      if (cost > move || cost >= (costs.get(index(to)) ?? Infinity)) continue;
      costs.set(index(to), cost);
      frontier.push(to);
    }
  }
  costs.delete(index(unit));
  return [...costs.keys()].map(i => tiles[i]);
}

export const squadOf = (encounter: Encounter) => encounter.units.filter(unit => unit.side === "squad");
export const swarmOf = (encounter: Encounter) => encounter.units.filter(unit => unit.side === "swarm");
/** The squad unit in a role, or nothing once it is neutralized. */
export const squadUnit = (encounter: Encounter, role: SquadRole) => squadOf(encounter).find(unit => unit.id === role);

/** The tiles a squad unit can still move to this turn. A neutralized unit has none. */
export function reachableTiles(encounter: Encounter, role: SquadRole): Tile[] {
  const unit = squadUnit(encounter, role);
  return !unit || encounter.outcome || unit.moved || unit.acted ? [] : reach(encounter, unit);
}

/** A fresh copy to mutate, so every command leaves the Encounter it was given untouched. */
function draftOf(encounter: Encounter): Encounter {
  return structuredClone({ ...encounter, events: [], undo: null });
}

/** Damages whatever stands on a tile: a unit, Cover, or a Relay Node drawing on Grid Integrity. */
function hit(draft: Encounter, at: Tile, amount: number, cause: HitCause) {
  const unit = unitAt(draft, at);
  const terrain = terrainAt(draft, at);
  if (unit) {
    unit.hp = Math.max(0, unit.hp - amount);
    draft.events.push({ type: "hit", at, target: nameOf(unit), amount, cause });
    if (!unit.hp) remove(draft, unit, "damage");
  } else if (terrain.cover) {
    draft.board[index(at)] = { ...terrain, cover: Math.max(0, terrain.cover - amount) };
    draft.events.push({ type: "hit", at, target: "Cover", amount, cause });
  } else if (terrain.relay && draft.gridIntegrity) {
    // However hard the blow, a Relay Node gives up one Grid Integrity per hit.
    draft.gridIntegrity--;
    draft.events.push({ type: "hit", at, target: "Relay Node", amount: 1, cause });
  }
}

function remove(draft: Encounter, unit: Unit, cause: "damage" | "pit") {
  // A pit takes a unit at any HP. Zero it so nothing still holding the unit treats it as standing.
  unit.hp = 0;
  draft.units.splice(draft.units.indexOf(unit), 1);
  draft.events.push({ type: "down", id: unit.id, unit: nameOf(unit), at: tileOf(unit), cause });
}

/** A unit that lands on a hazard falls into the pit or burns in the fire. */
function springHazard(draft: Encounter, unit: Unit) {
  const { hazard } = terrainAt(draft, unit);
  if (hazard === "pit") remove(draft, unit, "pit");
  if (hazard === "fire") hit(draft, tileOf(unit), burnDamage, "fire");
}

function place(draft: Encounter, unit: Unit, to: Tile) {
  Object.assign(unit, to);
  springHazard(draft, unit);
}

function isClear(encounter: Encounter, tile: Tile) {
  return !isSolid(encounter, tile) && !terrainAt(encounter, tile).hazard;
}

/**
 * Shoves a unit up to `maxTiles` tiles, or drags it when the Tactician pulls. It slides until something
 * stops it, and whatever stops it short bumps. A pit takes it as it crosses. Fire burns it only where it stops.
 */
function shove(draft: Encounter, unit: Unit, direction: Direction, type: "push" | "pull" = "push", maxTiles = 1) {
  const from = tileOf(unit);
  const slide = (to: Tile) => {
    if (sameTile(from, to)) return;
    draft.events.push({ type, unit: nameOf(unit), from, to, blocked: false });
    place(draft, unit, to);
  };
  let at = from;
  for (let left = maxTiles; left > 0 && terrainAt(draft, at).hazard !== "pit"; left--) {
    const to = step(at, direction);
    const ledge = onBoard(to) && terrainAt(draft, to).high && !terrainAt(draft, at).high;
    if (onBoard(to) && !ledge && !isSolid(draft, to)) {
      at = to;
      continue;
    }
    slide(at);
    if (!unit.hp) return;
    draft.events.push({ type, unit: nameOf(unit), from: at, to, blocked: true });
    // A Bump hurts both sides. A ledge or the board edge only bumps the unit pushed.
    if (onBoard(to) && !ledge) hit(draft, to, bumpDamage, "bump");
    return hit(draft, at, bumpDamage, "bump");
  }
  slide(at);
}

/** The Vanguard's Shield Bash and the Ram's slam: 1 damage, then a push if the target still stands. */
function bash(draft: Encounter, from: Tile, direction: Direction, maxTiles = 1) {
  const at = step(from, direction);
  if (!onBoard(at)) return;
  const target = unitAt(draft, at);
  hit(draft, at, bashDamage, "attack");
  if (target?.hp) shove(draft, target, direction, "push", maxTiles);
}

/** The tiles a shot crosses: up to and including the first solid thing, or out to the board edge. */
function lineOfFire(encounter: Encounter, from: Tile, direction: Direction): Tile[] {
  const line: Tile[] = [];
  for (let at = step(from, direction); onBoard(at); at = step(at, direction)) {
    line.push(at);
    if (isSolid(encounter, at)) break;
  }
  return line;
}

/** A piercing shot carries on through units and Cover. A Relay Node always stops it. */
function shoot(draft: Encounter, from: Tile, direction: Direction, damage: number, piercing: boolean) {
  for (let at = step(from, direction); onBoard(at); at = step(at, direction)) {
    if (!isSolid(draft, at)) continue;
    const { relay } = terrainAt(draft, at);
    hit(draft, at, damage, "attack");
    if (relay || !piercing) return;
  }
}

/** The way from one tile toward another in its row or column. */
const directionTo = (from: Tile, to: Tile) =>
  directions.find(direction => distance(step(from, direction), to) < distance(from, to))!;

interface Ability {
  name: string;
  targets(encounter: Encounter, unit: SquadUnit): Tile[];
  use(draft: Encounter, unit: SquadUnit, target: Tile): void;
}

export const abilities: Record<AbilityId, Ability> = {
  bash: {
    name: "Shield Bash",
    targets: (encounter, unit) => directions.map(direction => step(unit, direction))
      .filter(tile => onBoard(tile) && unitAt(encounter, tile)),
    use: (draft, unit, target) => bash(draft, unit, directionTo(unit, target), 1 + perkBonus(draft, "push")),
  },
  shot: {
    name: "Line Shot",
    // Aim at the first thing in each direction. Opening fire on a Relay Node is never worth offering.
    targets: (encounter, unit) => directions.flatMap(direction => lineOfFire(encounter, unit, direction).slice(-1))
      .filter(tile => isSolid(encounter, tile) && !terrainAt(encounter, tile).relay),
    use(draft, unit, target) {
      const { high } = terrainAt(draft, unit);
      const damage = shotDamage + perkBonus(draft, "shot") + (high ? highGroundBonus : 0);
      shoot(draft, unit, directionTo(unit, target), damage, high);
    },
  },
  swap: {
    name: "Swap",
    targets: (encounter, unit) => encounter.units
      .filter(other => other !== unit && distance(unit, other) <= swapRange + perkBonus(encounter, "range")).map(tileOf),
    use(draft, unit, target) {
      const other = unitAt(draft, target)!;
      const from = tileOf(unit);
      draft.events.push(
        { type: "move", unit: nameOf(unit), from, to: target },
        { type: "move", unit: nameOf(other), from: target, to: from },
      );
      Object.assign(unit, target);
      Object.assign(other, from);
      springHazard(draft, unit);
      springHazard(draft, other);
    },
  },
  pull: {
    name: "Pull",
    // A unit beside the Tactician has nowhere to be pulled to.
    targets: (encounter, unit) => encounter.units
      .filter(other => (other.x === unit.x || other.y === unit.y)
        && distance(unit, other) >= 2 && distance(unit, other) <= pullRange + perkBonus(encounter, "range"))
      .map(tileOf),
    use: (draft, unit, target) => shove(draft, unitAt(draft, target)!, directionTo(target, unit), "pull"),
  },
  cover: {
    name: "Deploy Cover",
    targets: (encounter, unit) => encounter.coverCharges
      ? tiles.filter(tile => distance(unit, tile) <= deployRange + perkBonus(encounter, "range") && isClear(encounter, tile))
      : [],
    use(draft, _unit, target) {
      terrainAt(draft, target).cover = coverHp;
      draft.coverCharges--;
      draft.events.push({ type: "deploy", at: target });
    },
  },
};

/** The tiles a squad unit can aim an ability at this turn. */
export function abilityTargets(encounter: Encounter, role: SquadRole, ability: AbilityId): Tile[] {
  const unit = squadUnit(encounter, role);
  if (!unit || encounter.outcome || unit.acted) return [];
  const known: readonly AbilityId[] = squadRoles[role].abilities;
  return known.includes(ability) ? abilities[ability].targets(encounter, unit) : [];
}

export function useAbility(encounter: Encounter, role: SquadRole, ability: AbilityId, target: Tile): Encounter {
  if (!abilityTargets(encounter, role, ability).some(tile => sameTile(tile, target))) {
    throw new RangeError(`${role} cannot use ${ability} on ${target.x},${target.y}`);
  }
  const draft = draftOf(encounter);
  const unit = squadUnit(draft, role)!;
  unit.acted = true;
  abilities[ability].use(draft, unit, tileOf(target));
  settle(draft);
  return draft;
}

interface Attack {
  name: string;
  /** The tiles the attack crosses from where its owner stands. */
  path(encounter: Encounter, from: Tile, direction: Direction): Tile[];
  resolve(draft: Encounter, from: Tile, direction: Direction): void;
}

const adjacent = (_encounter: Encounter, from: Tile, direction: Direction) => [step(from, direction)].filter(onBoard);

export const attacks: Record<AttackId, Attack> = {
  strike: {
    name: "Strike",
    path: adjacent,
    resolve: (draft, from, direction) => adjacent(draft, from, direction)
      .forEach(at => hit(draft, at, strikeDamage, "attack")),
  },
  slam: { name: "Slam", path: adjacent, resolve: (draft, from, direction) => bash(draft, from, direction) },
  spit: {
    name: "Spit",
    path: lineOfFire,
    resolve: (draft, from, direction) => shoot(draft, from, direction, shotDamage, false),
  },
};

/** The attack a swarm unit's Intent will resolve. */
export const attackOf = (unit: SwarmUnit) => attacks[statsOf(unit).attack];

export interface IntentForecast {
  id: string;
  from: Tile;
  direction: Direction;
  path: Tile[];
  events: EncounterEvent[];
}

/**
 * Resolves the swarm's Intents in order on a draft and reports what each one did. An Intent whose
 * owner an earlier Intent neutralized never resolves, and one whose owner was displaced resolves
 * from where it now stands.
 */
function resolveIntents(draft: Encounter, due: (owner: SwarmUnit) => boolean = () => true): IntentForecast[] {
  // Check each owner as its turn comes, not up front: an earlier Intent may have neutralized it.
  return swarmOf(draft).flatMap(owner => {
    if (!owner.hp || !due(owner)) return [];
    const attack = attackOf(owner);
    const from = tileOf(owner);
    const path = attack.path(draft, from, owner.intent);
    const before = draft.events.length;
    attack.resolve(draft, from, owner.intent);
    return [{ id: owner.id, from, direction: owner.intent, path, events: draft.events.slice(before) }];
  });
}

/** What End Turn will do, Intent by Intent, if the squad does nothing more. */
export function forecastTurn(encounter: Encounter) {
  const draft = draftOf(encounter);
  const intents = encounter.outcome ? [] : resolveIntents(draft);
  return { intents, gridIntegrity: draft.gridIntegrity };
}

export function forecastIntents(encounter: Encounter): IntentForecast[] {
  return forecastTurn(encounter).intents;
}

const totalHp = (units: Unit[]) => units.reduce((total, unit) => total + unit.hp, 0);

// What the swarm's choice of stop weighs: its prey first, the other side less, its own side against.
const preyWeight = 3;
const otherWeight = 2;
const friendlyFireWeight = 4;
/** One point of harm outweighs any distance across the board. */
const harmWeight = 20;
const facingBonus = 0.5;

/**
 * How much the Intents declared so far would hurt with this unit attacking from a tile. They resolve
 * in order, so a unit neither blocks an ally's shot nor stands in it.
 */
function harm(encounter: Encounter, declared: SwarmUnit[], attacker: SwarmUnit, from: Tile, direction: Direction) {
  // Intents can move or remove units. Cover damage replaces a tile in the trial's board array.
  const trial: Encounter = {
    ...encounter,
    board: encounter.board.slice(),
    units: encounter.units.map(unit => ({ ...unit })),
    events: [],
    undo: null,
  };
  Object.assign(swarmOf(trial).find(unit => unit.id === attacker.id)!, from, { intent: direction });
  resolveIntents(trial, owner => owner.id === attacker.id || declared.some(unit => unit.id === owner.id));
  const gridLoss = encounter.gridIntegrity - trial.gridIntegrity;
  const squadLoss = totalHp(squadOf(encounter)) - totalHp(squadOf(trial));
  const swarmLoss = totalHp(swarmOf(encounter)) - totalHp(swarmOf(trial));
  const huntsRelays = statsOf(attacker).hunts === "relays";
  return gridLoss * (huntsRelays ? preyWeight : otherWeight)
    + squadLoss * (huntsRelays ? otherWeight : preyWeight)
    - swarmLoss * friendlyFireWeight;
}

/** Moves each swarm unit in turn and declares its next Intent. No dice: the same board goes the same way. */
function advanceSwarm(draft: Encounter) {
  const prey = [...tiles.filter(tile => terrainAt(draft, tile).relay), ...squadOf(draft).map(tileOf)];
  const declared: SwarmUnit[] = [];
  for (const attacker of swarmOf(draft)) {
    let best = { value: -Infinity, stop: tileOf(attacker), direction: attacker.intent };
    for (const stop of [tileOf(attacker), ...reach(draft, attacker)]) {
      const nearest = prey.reduce((a, b) => distance(stop, b) < distance(stop, a) ? b : a);
      for (const direction of directions) {
        // Hurt something if it can. Otherwise close on the nearest Relay Node or squad unit and face it.
        const facing = distance(step(stop, direction), nearest) < distance(stop, nearest) ? facingBonus : 0;
        const value = harm(draft, declared, attacker, stop, direction) * harmWeight
          - distance(stop, nearest) + facing;
        if (value > best.value) best = { value, stop, direction };
      }
    }
    Object.assign(attacker, best.stop, { intent: best.direction });
    declared.push(attacker);
  }
}

/** Ends the Encounter the moment either side has lost. */
function settle(draft: Encounter) {
  if (!draft.gridIntegrity) draft.outcome = "grid-lost";
  else if (!squadOf(draft).length) draft.outcome = "squad-lost";
  else if (!swarmOf(draft).length) draft.outcome = "routed";
}

/** Resolves the swarm's Intents in order, then readies the next turn or ends the Encounter. */
export function endTurn(encounter: Encounter): Encounter {
  if (encounter.outcome) throw new RangeError("The Encounter is over");
  const draft = draftOf(encounter);
  resolveIntents(draft);
  settle(draft);
  if (draft.outcome) return draft;
  if (draft.turn === turnLimit) {
    draft.outcome = "held";
    return draft;
  }
  draft.turn++;
  advanceSwarm(draft);
  for (const unit of squadOf(draft)) Object.assign(unit, { moved: false, acted: false });
  return draft;
}

export function moveUnit(encounter: Encounter, role: SquadRole, to: Tile): Encounter {
  if (!reachableTiles(encounter, role).some(tile => sameTile(tile, to))) {
    throw new RangeError(`${role} cannot move to ${to.x},${to.y}`);
  }
  const draft = draftOf(encounter);
  const unit = squadUnit(draft, role)!;
  draft.events.push({ type: "move", unit: nameOf(unit), from: tileOf(unit), to: tileOf(to) });
  unit.moved = true;
  place(draft, unit, to);
  settle(draft);
  // A move that ends the Encounter stands.
  if (!draft.outcome) draft.undo = { ...encounter, undo: null };
  return draft;
}

export function undoMove(encounter: Encounter): Encounter {
  if (!encounter.undo) throw new RangeError("No move to undo");
  return encounter.undo;
}

/** What an Encounter starts from. An Operation carries Grid Integrity, the squad's HP and its Perks into the next. */
export interface Carryover {
  gridIntegrity: number;
  swarmSize: number;
  /** The HP of each squad unit still standing. A role left out stays down. */
  squad: Partial<Record<SquadRole, number>>;
  perks: PerkId[];
}

export function createEncounter(seed: string, carried: Partial<Carryover> = {}): Encounter {
  const { gridIntegrity = fullGridIntegrity, swarmSize = standardSwarmSize, perks = [] } = carried;
  // A squad nobody carried in is fresh: every unit at the HP in its table.
  const squad = carried.squad ?? Object.fromEntries(squadRoleIds.map(role => [role, squadRoles[role].hp]));
  const random = createRandom(seed);
  const board = Array.from({ length: boardSize ** 2 }, (): Terrain => (
    { high: false, hazard: null, cover: 0, relay: false }
  ));
  const encounter: Encounter = {
    turn: 1, gridIntegrity, coverCharges: startingCoverCharges + bonusOf(perks, "coverCharges"), perks: [...perks],
    board, units: [], outcome: null, events: [], undo: null,
  };
  const clearRows = (from: number, to: number) =>
    random.shuffle(tiles.filter(tile => tile.y >= from && tile.y <= to && isClear(encounter, tile)));

  // Relay Nodes hold the middle rows, spread out so one push cannot threaten two.
  const relays: Tile[] = [];
  const relayCount = random.nextInt(3, 4);
  for (const tile of clearRows(3, 5)) {
    if (relays.length < relayCount && relays.every(relay => distance(relay, tile) > 2)) relays.push(tile);
  }
  for (const relay of relays) terrainAt(encounter, relay).relay = true;

  for (const centre of clearRows(1, 6).slice(0, 3)) {
    for (const tile of tiles) {
      if (distance(centre, tile) === 0 || (distance(centre, tile) === 1 && random.nextFloat() < 0.6)) {
        terrainAt(encounter, tile).high = true;
      }
    }
  }

  const middle = clearRows(1, 6);
  for (const tile of middle.splice(0, 2)) terrainAt(encounter, tile).hazard = "pit";
  for (const tile of middle.splice(0, random.nextInt(2, 3))) terrainAt(encounter, tile).hazard = "fire";
  for (const tile of middle.splice(0, random.nextInt(4, 5))) terrainAt(encounter, tile).cover = coverHp;

  // The squad deploys among the southern Relay Nodes, close enough to engage on the first turn.
  const ground = clearRows(5, 6);
  // Room to move: apart from the rest of the squad, with open ground on two sides or more.
  const roomy = (tile: Tile) => encounter.units.every(unit => distance(unit, tile) > 1)
    && directions.map(direction => step(tile, direction))
      .filter(beside => onBoard(beside) && isClear(encounter, beside)).length >= 2;
  for (const role of squadRoleIds) {
    const hp = squad[role];
    if (!hp) continue;
    const [tile] = ground.splice(Math.max(0, ground.findIndex(roomy)), 1);
    encounter.units.push({ id: role, side: "squad", role, ...tile, hp, moved: false, acted: false });
  }
  const breach = clearRows(0, 1);
  // One of each archetype, and the Seed picks the rest.
  const archetypes = Object.keys(swarmRoles) as SwarmRole[];
  const pack = Array.from({ length: swarmSize }, (_, i) => archetypes[i] ?? random.pick(archetypes));
  for (const [i, role] of pack.entries()) {
    encounter.units.push({
      id: `${role}-${i + 1}`, side: "swarm", role, ...breach.pop()!, hp: swarmRoles[role].hp, intent: "south",
    });
  }
  // The swarm pours out of the breach and declares its Intents before the squad's first turn.
  advanceSwarm(encounter);
  return encounter;
}
