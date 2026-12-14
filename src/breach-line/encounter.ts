import { createRandom } from "../kit/seed";

export const BOARD_SIZE = 8;
export const FULL_GRID_INTEGRITY = 6;
export const TURN_LIMIT = 6;
export const COVER_HP = 2;
const BURN_DAMAGE = 1;
const BUMP_DAMAGE = 1;
const BASH_DAMAGE = 1;
const SHOT_DAMAGE = 2;
const STRIKE_DAMAGE = 2;
const HIGH_GROUND_BONUS = 1;
const SWAP_RANGE = 3;
const DEPLOY_RANGE = 2;
const COVER_CHARGES = 2;

export interface Tile { x: number; y: number }
export type Direction = "north" | "east" | "south" | "west";

export interface Terrain {
  high: boolean;
  hazard: "pit" | "fire" | null;
  /** Remaining Cover HP. Zero means no Cover stands here. */
  cover: number;
  relay: boolean;
}

export type AbilityId = "bash" | "shot" | "swap" | "cover";

export const SQUAD = {
  vanguard: { name: "Vanguard", hp: 5, move: 4, abilities: ["bash"] },
  marksman: { name: "Marksman", hp: 3, move: 3, abilities: ["shot"] },
  tactician: { name: "Tactician", hp: 3, move: 4, abilities: ["swap", "cover"] },
} as const satisfies Record<string, { name: string; hp: number; move: number; abilities: readonly AbilityId[] }>;
export type SquadRole = keyof typeof SQUAD;

export type AttackId = "strike" | "slam" | "spit";

/** Each swarm archetype telegraphs one attack and leans toward the squad or the Relay Nodes. */
export const SWARM = {
  skitter: { name: "Skitter", hp: 2, move: 3, attack: "strike", hunts: "squad" },
  ram: { name: "Ram", hp: 3, move: 2, attack: "slam", hunts: "relays" },
  spitter: { name: "Spitter", hp: 2, move: 2, attack: "spit", hunts: "relays" },
} as const satisfies Record<string, { name: string; hp: number; move: number; attack: AttackId; hunts: "squad" | "relays" }>;
export type SwarmRole = keyof typeof SWARM;

interface Piece extends Tile { id: string; hp: number }
export interface SquadUnit extends Piece { side: "squad"; role: SquadRole; moved: boolean; acted: boolean }
export interface SwarmUnit extends Piece { side: "swarm"; role: SwarmRole; intent: Direction }
export type Unit = SquadUnit | SwarmUnit;

export type Outcome = "routed" | "held" | "grid-lost" | "squad-lost";

/** What one command did, in order. `target` and `unit` are display names. */
export type BattleEvent =
  | { type: "hit"; at: Tile; target: string; amount: number; cause: "attack" | "bump" | "fire" }
  | { type: "move"; unit: string; from: Tile; to: Tile }
  | { type: "push"; unit: string; from: Tile; to: Tile; blocked: boolean }
  | { type: "down"; unit: string; at: Tile; cause: "damage" | "pit" }
  | { type: "deploy"; at: Tile };

export interface Encounter {
  seed: string;
  turn: number;
  gridIntegrity: number;
  /** Row-major, `BOARD_SIZE` tiles per row. Read it through `terrainAt`. */
  board: Terrain[];
  units: Unit[];
  coverCharges: number;
  outcome: Outcome | null;
  /** What the command that produced this Encounter did. */
  events: BattleEvent[];
  /** The Encounter before the latest move, until an ability or End Turn commits it. */
  undo: Encounter | null;
}

const STEPS: Record<Direction, Tile> = {
  north: { x: 0, y: -1 }, east: { x: 1, y: 0 }, south: { x: 0, y: 1 }, west: { x: -1, y: 0 },
};
export const DIRECTIONS = Object.keys(STEPS) as Direction[];

const TILES = Array.from({ length: BOARD_SIZE ** 2 }, (_, i): Tile => (
  { x: i % BOARD_SIZE, y: Math.floor(i / BOARD_SIZE) }
));
const index = ({ x, y }: Tile) => y * BOARD_SIZE + x;
const tileOf = ({ x, y }: Tile): Tile => ({ x, y });
const distance = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const onBoard = ({ x, y }: Tile) => x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE;
const step = (from: Tile, direction: Direction): Tile => (
  { x: from.x + STEPS[direction].x, y: from.y + STEPS[direction].y }
);

export const sameTile = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;
export const terrainAt = (encounter: Encounter, tile: Tile) => encounter.board[index(tile)];
export const unitAt = (encounter: Encounter, tile: Tile) => encounter.units.find(unit => sameTile(unit, tile));
export const nameOf = (unit: Unit) => unit.side === "squad" ? SQUAD[unit.role].name : SWARM[unit.role].name;
const moveOf = (unit: Unit) => unit.side === "squad" ? SQUAD[unit.role].move : SWARM[unit.role].move;

/** Units, Cover and Relay Nodes stop movement, pushes and shots. */
function isSolid(encounter: Encounter, tile: Tile) {
  const terrain = terrainAt(encounter, tile);
  return terrain.cover > 0 || terrain.relay || unitAt(encounter, tile) !== undefined;
}

function reach(encounter: Encounter, unit: Unit): Tile[] {
  const costs = new Map([[index(unit), 0]]);
  const frontier = [tileOf(unit)];
  // Climbing costs double, so a tile can be reached again more cheaply: relax it and revisit.
  for (const from of frontier) {
    for (const direction of DIRECTIONS) {
      const to = step(from, direction);
      if (!onBoard(to) || isSolid(encounter, to)) continue;
      const terrain = terrainAt(encounter, to);
      // Nobody walks into a pit, and the swarm will not walk into fire.
      if (terrain.hazard === "pit" || (terrain.hazard === "fire" && unit.side === "swarm")) continue;
      const cost = costs.get(index(from))! + (terrain.high && !terrainAt(encounter, from).high ? 2 : 1);
      if (cost > moveOf(unit) || cost >= (costs.get(index(to)) ?? Infinity)) continue;
      costs.set(index(to), cost);
      frontier.push(to);
    }
  }
  costs.delete(index(unit));
  return [...costs.keys()].map(i => TILES[i]);
}

const squadUnit = (encounter: Encounter, id: string) =>
  encounter.units.find((unit): unit is SquadUnit => unit.side === "squad" && unit.id === id);

/** The tiles a squad unit can still move to this turn. A neutralized unit has none. */
export function reachableTiles(encounter: Encounter, id: string): Tile[] {
  const unit = squadUnit(encounter, id);
  return !unit || encounter.outcome || unit.moved || unit.acted ? [] : reach(encounter, unit);
}

const squadOf = (encounter: Encounter) => encounter.units.filter(unit => unit.side === "squad");
const swarmOf = (encounter: Encounter) => encounter.units.filter(unit => unit.side === "swarm");

/** A fresh copy to mutate, so every command leaves the Encounter it was given untouched. */
function draftOf(encounter: Encounter): Encounter {
  return structuredClone({ ...encounter, events: [], undo: null });
}

/** Damages whatever stands on a tile: a unit, Cover, or a Relay Node drawing on Grid Integrity. */
function hit(draft: Encounter, at: Tile, amount: number, cause: "attack" | "bump" | "fire") {
  const unit = unitAt(draft, at);
  const terrain = terrainAt(draft, at);
  if (unit) {
    unit.hp = Math.max(0, unit.hp - amount);
    draft.events.push({ type: "hit", at, target: nameOf(unit), amount, cause });
    if (!unit.hp) remove(draft, unit, "damage");
  } else if (terrain.cover) {
    terrain.cover = Math.max(0, terrain.cover - amount);
    draft.events.push({ type: "hit", at, target: "Cover", amount, cause });
  } else if (terrain.relay && draft.gridIntegrity) {
    // However hard the blow, a Relay Node gives up one Grid Integrity per hit.
    draft.gridIntegrity--;
    draft.events.push({ type: "hit", at, target: "Relay Node", amount: 1, cause });
  }
}

function remove(draft: Encounter, unit: Unit, cause: "damage" | "pit") {
  draft.units.splice(draft.units.indexOf(unit), 1);
  draft.events.push({ type: "down", unit: nameOf(unit), at: tileOf(unit), cause });
}

/** A unit that lands on a hazard falls into the pit or burns in the fire. */
function springHazard(draft: Encounter, unit: Unit) {
  const { hazard } = terrainAt(draft, unit);
  if (hazard === "pit") remove(draft, unit, "pit");
  if (hazard === "fire") hit(draft, tileOf(unit), BURN_DAMAGE, "fire");
}

function place(draft: Encounter, unit: Unit, to: Tile) {
  Object.assign(unit, to);
  springHazard(draft, unit);
}

function isClear(encounter: Encounter, tile: Tile) {
  return !isSolid(encounter, tile) && !terrainAt(encounter, tile).hazard;
}

function push(draft: Encounter, unit: Unit, direction: Direction) {
  const from = tileOf(unit);
  const to = step(from, direction);
  const ledge = onBoard(to) && terrainAt(draft, to).high && !terrainAt(draft, from).high;
  const blocked = !onBoard(to) || ledge || isSolid(draft, to);
  draft.events.push({ type: "push", unit: nameOf(unit), from, to, blocked });
  if (!blocked) return place(draft, unit, to);
  // A collision hurts both sides. A ledge or the board edge only hurts the unit pushed.
  if (onBoard(to) && !ledge) hit(draft, to, BUMP_DAMAGE, "bump");
  hit(draft, from, BUMP_DAMAGE, "bump");
}

/** The Vanguard's Shield Bash and the Ram's slam: 1 damage, then a push if the target still stands. */
function bash(draft: Encounter, from: Tile, direction: Direction) {
  const at = step(from, direction);
  if (!onBoard(at)) return;
  const target = unitAt(draft, at);
  hit(draft, at, BASH_DAMAGE, "attack");
  if (target?.hp) push(draft, target, direction);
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

const directionTo = (from: Tile, to: Tile) => DIRECTIONS.find(direction => sameTile(step(from, direction), to))!;

interface Ability {
  name: string;
  targets(encounter: Encounter, unit: SquadUnit): Tile[];
  use(draft: Encounter, unit: SquadUnit, target: Tile): void;
}

export const ABILITIES: Record<AbilityId, Ability> = {
  bash: {
    name: "Shield Bash",
    targets: (encounter, unit) => DIRECTIONS.map(direction => step(unit, direction))
      .filter(tile => onBoard(tile) && unitAt(encounter, tile)),
    use: (draft, unit, target) => bash(draft, unit, directionTo(unit, target)),
  },
  shot: {
    name: "Line Shot",
    // Aim at the first thing in each direction. Opening fire on a Relay Node is never worth offering.
    targets: (encounter, unit) => DIRECTIONS.flatMap(direction => lineOfFire(encounter, unit, direction).slice(-1))
      .filter(tile => isSolid(encounter, tile) && !terrainAt(encounter, tile).relay),
    use(draft, unit, target) {
      const direction = DIRECTIONS.find(direction => lineOfFire(draft, unit, direction).some(tile => sameTile(tile, target)))!;
      const { high } = terrainAt(draft, unit);
      shoot(draft, unit, direction, SHOT_DAMAGE + (high ? HIGH_GROUND_BONUS : 0), high);
    },
  },
  swap: {
    name: "Swap",
    targets: (encounter, unit) => encounter.units
      .filter(other => other !== unit && distance(unit, other) <= SWAP_RANGE).map(tileOf),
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
  cover: {
    name: "Deploy Cover",
    targets: (encounter, unit) => encounter.coverCharges
      ? TILES.filter(tile => distance(unit, tile) <= DEPLOY_RANGE && isClear(encounter, tile))
      : [],
    use(draft, _unit, target) {
      terrainAt(draft, target).cover = COVER_HP;
      draft.coverCharges--;
      draft.events.push({ type: "deploy", at: target });
    },
  },
};

/** The tiles a squad unit can aim an ability at this turn. */
export function abilityTargets(encounter: Encounter, id: string, ability: AbilityId): Tile[] {
  const unit = squadUnit(encounter, id);
  if (!unit || encounter.outcome || unit.acted) return [];
  const abilities: readonly AbilityId[] = SQUAD[unit.role].abilities;
  return abilities.includes(ability) ? ABILITIES[ability].targets(encounter, unit) : [];
}

export function useAbility(encounter: Encounter, id: string, ability: AbilityId, target: Tile): Encounter {
  if (!abilityTargets(encounter, id, ability).some(tile => sameTile(tile, target))) {
    throw new RangeError(`${id} cannot use ${ability} on ${target.x},${target.y}`);
  }
  const draft = draftOf(encounter);
  const unit = squadUnit(draft, id)!;
  unit.acted = true;
  ABILITIES[ability].use(draft, unit, tileOf(target));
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

export const ATTACKS: Record<AttackId, Attack> = {
  strike: {
    name: "Strike",
    path: adjacent,
    resolve: (draft, from, direction) => adjacent(draft, from, direction)
      .forEach(at => hit(draft, at, STRIKE_DAMAGE, "attack")),
  },
  slam: { name: "Slam", path: adjacent, resolve: bash },
  spit: {
    name: "Spit",
    path: lineOfFire,
    resolve: (draft, from, direction) => shoot(draft, from, direction, SHOT_DAMAGE, false),
  },
};

function resolveIntent(draft: Encounter, enemy: SwarmUnit) {
  ATTACKS[SWARM[enemy.role].attack].resolve(draft, tileOf(enemy), enemy.intent);
}

export interface IntentForecast {
  id: string;
  role: SwarmRole;
  from: Tile;
  direction: Direction;
  path: Tile[];
  /** What the Intent does if nothing else changes before it resolves. */
  events: BattleEvent[];
}

/** Every swarm unit's telegraphed Intent, resolved alone against the board as it stands. */
export function forecastIntents(encounter: Encounter): IntentForecast[] {
  return swarmOf(encounter).map(enemy => {
    const trial = draftOf(encounter);
    resolveIntent(trial, enemy);
    return {
      id: enemy.id, role: enemy.role, from: tileOf(enemy), direction: enemy.intent,
      path: ATTACKS[SWARM[enemy.role].attack].path(encounter, enemy, enemy.intent),
      events: trial.events,
    };
  });
}

const totalHp = (units: Unit[]) => units.reduce((total, unit) => total + unit.hp, 0);

/**
 * How much the swarm's Intents so far would hurt with this unit attacking from a tile: what the unit
 * hunts counts most, and its own side counts against. Earlier units' Intents resolve first, so a unit
 * neither blocks an ally's shot nor stands in it.
 */
function threat(encounter: Encounter, planned: SwarmUnit[], enemy: SwarmUnit, from: Tile, direction: Direction) {
  const trial = draftOf(encounter);
  const mover = trial.units.find(unit => unit.id === enemy.id) as SwarmUnit;
  Object.assign(mover, from, { intent: direction });
  for (const ally of swarmOf(trial)) {
    if (ally.hp && (ally === mover || planned.some(unit => unit.id === ally.id))) resolveIntent(trial, ally);
  }
  const gridLoss = encounter.gridIntegrity - trial.gridIntegrity;
  const squadLoss = totalHp(squadOf(encounter)) - totalHp(squadOf(trial));
  const swarmLoss = totalHp(swarmOf(encounter)) - totalHp(swarmOf(trial));
  const relays = SWARM[enemy.role].hunts === "relays";
  return gridLoss * (relays ? 3 : 2) + squadLoss * (relays ? 2 : 3) - swarmLoss * 4;
}

/** Moves each swarm unit in turn and sets its next Intent. No dice: the same board plans the same way. */
function advanceSwarm(draft: Encounter) {
  const prey = [...TILES.filter(tile => terrainAt(draft, tile).relay), ...squadOf(draft).map(tileOf)];
  const planned: SwarmUnit[] = [];
  for (const enemy of swarmOf(draft)) {
    let best = { value: -Infinity, stop: tileOf(enemy), direction: enemy.intent };
    for (const stop of [tileOf(enemy), ...reach(draft, enemy)]) {
      const nearest = prey.reduce((a, b) => distance(stop, b) < distance(stop, a) ? b : a);
      for (const direction of DIRECTIONS) {
        // Hurt something if it can. Otherwise close on the nearest Relay Node or squad unit and face it.
        const facing = distance(step(stop, direction), nearest) < distance(stop, nearest) ? 0.5 : 0;
        const value = threat(draft, planned, enemy, stop, direction) * 20 - distance(stop, nearest) + facing;
        if (value > best.value) best = { value, stop, direction };
      }
    }
    Object.assign(enemy, best.stop, { intent: best.direction });
    planned.push(enemy);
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
  for (const enemy of swarmOf(draft)) {
    // An earlier Intent may have neutralized this one's owner.
    if (enemy.hp) resolveIntent(draft, enemy);
  }
  settle(draft);
  if (draft.outcome) return draft;
  if (draft.turn === TURN_LIMIT) {
    draft.outcome = "held";
    return draft;
  }
  draft.turn++;
  advanceSwarm(draft);
  for (const unit of squadOf(draft)) Object.assign(unit, { moved: false, acted: false });
  return draft;
}

export function moveUnit(encounter: Encounter, id: string, to: Tile): Encounter {
  if (!reachableTiles(encounter, id).some(tile => sameTile(tile, to))) {
    throw new RangeError(`${id} cannot move to ${to.x},${to.y}`);
  }
  const draft = draftOf(encounter);
  const unit = squadUnit(draft, id)!;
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

export function createEncounter(seed: string): Encounter {
  const random = createRandom(seed);
  const board = Array.from({ length: BOARD_SIZE ** 2 }, (): Terrain => (
    { high: false, hazard: null, cover: 0, relay: false }
  ));
  const encounter: Encounter = {
    seed, turn: 1, gridIntegrity: FULL_GRID_INTEGRITY, coverCharges: COVER_CHARGES,
    board, units: [], outcome: null, events: [], undo: null,
  };
  const clearRows = (from: number, to: number) =>
    random.shuffle(TILES.filter(tile => tile.y >= from && tile.y <= to && isClear(encounter, tile)));

  // Relay Nodes hold the middle rows, spread out so one push cannot threaten two.
  const relays: Tile[] = [];
  const relayCount = random.nextInt(3, 4);
  for (const tile of clearRows(3, 5)) {
    if (relays.length < relayCount && relays.every(relay => distance(relay, tile) > 2)) relays.push(tile);
  }
  for (const relay of relays) terrainAt(encounter, relay).relay = true;

  for (const centre of clearRows(1, 6).slice(0, 3)) {
    for (const tile of TILES) {
      if (distance(centre, tile) === 0 || (distance(centre, tile) === 1 && random.nextFloat() < 0.6)) {
        terrainAt(encounter, tile).high = true;
      }
    }
  }

  const middle = clearRows(1, 6);
  for (const tile of middle.splice(0, 2)) terrainAt(encounter, tile).hazard = "pit";
  for (const tile of middle.splice(0, random.nextInt(2, 3))) terrainAt(encounter, tile).hazard = "fire";
  for (const tile of middle.splice(0, random.nextInt(4, 5))) terrainAt(encounter, tile).cover = COVER_HP;

  // The squad deploys among the southern Relay Nodes, close enough to engage on the first turn.
  const deployment = clearRows(5, 6);
  // Room to move: apart from the rest of the squad, with open ground on two sides or more.
  const roomy = (tile: Tile) => encounter.units.every(unit => distance(unit, tile) > 1)
    && DIRECTIONS.map(direction => step(tile, direction))
      .filter(beside => onBoard(beside) && isClear(encounter, beside)).length >= 2;
  for (const role of Object.keys(SQUAD) as SquadRole[]) {
    const [tile] = deployment.splice(Math.max(0, deployment.findIndex(roomy)), 1);
    encounter.units.push({ id: role, side: "squad", role, ...tile, hp: SQUAD[role].hp, moved: false, acted: false });
  }
  const breach = clearRows(0, 1);
  // One of each archetype, and a fourth the Seed picks.
  const pack: SwarmRole[] = ["skitter", "ram", "spitter", random.pick(Object.keys(SWARM) as SwarmRole[])];
  for (const [i, role] of pack.entries()) {
    encounter.units.push({
      id: `${role}-${i + 1}`, side: "swarm", role, ...breach.pop()!, hp: SWARM[role].hp, intent: "south",
    });
  }
  // The swarm pours out of the breach and telegraphs before the squad's first turn.
  advanceSwarm(encounter);
  return encounter;
}
