import { createRandom } from "../kit/seed";
import { stepsPerSecond } from "../kit/timestep";

export const TICKS_PER_SECOND = stepsPerSecond;
export const SUPPLY_CAP = 160;
export const MILL_CAP = 3;
export const BASE_INCOME = 3;
export const FORT_HP = 110;
export const STRONGHOLD_HP = 240;
export const CAPTURE_RADIUS = 0.032;
export const MELEE_RANGE = 0.04;
export const TURRET_RANGE = 0.14;
export const CAPTURE_GOAL = 96;
export const ATTACK_INTERVAL_TICKS = 6;

const SUPPLY_SCALE = 120;
const SIDES: readonly SideId[] = ["player", "enemy"];

export type SideId = "player" | "enemy";
export type OrderKind = "Mill" | "Skirmisher" | "Vanguard" | "Fortify";
export type UnitKind = "Skirmisher" | "Vanguard";
export type CommanderTendency = "Rush" | "Boom" | "Turtle";
export type MatchResult = "win" | "loss";

export const ORDER_KINDS: readonly OrderKind[] = ["Mill", "Skirmisher", "Vanguard", "Fortify"];

export interface Fort {
  position: number;
  hp: number;
  maxHp: number;
  turretCooldown: number;
}

export interface SideState {
  supply: number;
  mills: number;
  position: number;
  hp: number;
  maxHp: number;
  fort: Fort | null;
}

export interface FlagCapture {
  side: SideId;
  progress: number;
}

export interface MilepostFlag {
  index: number;
  position: number;
  owner: SideId | null;
  capture: FlagCapture | null;
  fort: Fort | null;
}

export interface Unit {
  id: number;
  side: SideId;
  type: UnitKind;
  position: number;
  hp: number;
  maxHp: number;
  armor: number;
  attackCooldown: number;
}

export interface CommanderState {
  tendency: CommanderTendency;
  nextDecision: number;
  purchases: number;
  pending: OrderKind | null;
}

export type SimEvent =
  | { type: "mill"; side: SideId; count: number }
  | { type: "spawn"; side: SideId; unitId: number; unitType: UnitKind; position: number }
  | { type: "fortify"; side: SideId; position: number }
  | { type: "capture"; side: SideId; flagIndex: number; position: number }
  | { type: "turret"; side: SideId; from: number; to: number; targetId: number }
  | {
    type: "hit";
    side: SideId;
    position: number;
    unitId?: number;
    stronghold: boolean;
    splash?: boolean;
    amount: number;
    sourcePosition?: number;
  }
  | { type: "unit-down"; side: SideId; unitType: UnitKind; position: number }
  | { type: "barricade-break"; side: SideId; position: number };

export interface Match {
  seed: string;
  tick: number;
  result: MatchResult | null;
  peakIncome: number;
  events: SimEvent[];
  sides: Record<SideId, SideState>;
  flags: MilepostFlag[];
  units: Unit[];
  nextUnitId: number;
  commander: CommanderState;
}

export interface RunSummary {
  seconds: number;
  peakIncome: number;
  flagsHeld: number;
  score: number;
  commanderTendency: CommanderTendency;
}

interface UnitStats {
  cost: number;
  hp: number;
  speed: number;
  capture: number;
  damage: number;
  siege: number;
  splash: number;
  armor: number;
}

export const UNIT_STATS: Readonly<Record<UnitKind, UnitStats>> = {
  Skirmisher: { cost: 25, hp: 34, speed: 0.14, capture: 2, damage: 2, siege: 2, splash: 0, armor: 0 },
  Vanguard: { cost: 55, hp: 108, speed: 0.085, capture: 1, damage: 4, siege: 7, splash: 1, armor: 0.5 },
};

interface CommanderStyle {
  tendency: CommanderTendency;
  opening: readonly OrderKind[];
  preferences: readonly OrderKind[];
}

const COMMANDER_STYLES: readonly CommanderStyle[] = [
  { tendency: "Rush", opening: ["Skirmisher", "Skirmisher"], preferences: ["Skirmisher", "Skirmisher", "Vanguard", "Fortify"] },
  { tendency: "Boom", opening: ["Mill", "Mill"], preferences: ["Mill", "Skirmisher", "Vanguard", "Vanguard", "Fortify"] },
  { tendency: "Turtle", opening: ["Fortify", "Vanguard"], preferences: ["Fortify", "Vanguard", "Vanguard", "Skirmisher", "Mill"] },
];

function addSupply(current: number, incomePerSecond: number): number {
  const nextUnits = Math.round(current * SUPPLY_SCALE) + Math.round(incomePerSecond * 2);
  return Math.min(SUPPLY_CAP, nextUnits / SUPPLY_SCALE);
}

function spendSupply(current: number, cost: number): number {
  const nextUnits = Math.round(current * SUPPLY_SCALE) - Math.round(cost * SUPPLY_SCALE);
  return Math.max(0, nextUnits / SUPPLY_SCALE);
}

function createSide(position: number): SideState {
  return { supply: 90, mills: 0, position, hp: STRONGHOLD_HP, maxHp: STRONGHOLD_HP, fort: null };
}

export function createMatch(seed: string): Match {
  const random = createRandom(seed);
  const style = COMMANDER_STYLES[random.nextInt(0, COMMANDER_STYLES.length - 1)];
  return {
    seed,
    tick: 0,
    result: null,
    peakIncome: BASE_INCOME,
    events: [],
    sides: { player: createSide(0), enemy: createSide(1) },
    flags: [0.25, 0.5, 0.75].map((position, index) => ({
      index,
      position,
      owner: null,
      capture: null,
      fort: null,
    })),
    units: [],
    nextUnitId: 1,
    commander: {
      tendency: style.tendency,
      nextDecision: random.nextInt(12, 19) * ATTACK_INTERVAL_TICKS,
      purchases: 0,
      pending: null,
    },
  };
}

export function getIncome(match: Match, side: SideId): number {
  const held = match.flags.filter(flag => flag.owner === side).length;
  return BASE_INCOME + match.sides[side].mills * 2.5 + held * 2;
}

export function getOrderCost(match: Match, side: SideId, action: OrderKind): number {
  switch (action) {
    case "Mill":
      return 40 + match.sides[side].mills * 20;
    case "Skirmisher":
      return 25;
    case "Vanguard":
      return 55;
    case "Fortify":
      return 35;
  }
}

function getFortifyTarget(match: Match, side: SideId): MilepostFlag | SideState {
  if (side === "player") {
    for (let i = match.flags.length - 1; i >= 0; i -= 1) {
      if (match.flags[i].owner === side) return match.flags[i];
    }
    return match.sides[side];
  }
  return match.flags.find(flag => flag.owner === side) ?? match.sides[side];
}

function hasRoomForOrder(match: Match, side: SideId, action: OrderKind): boolean {
  if (action === "Mill") return match.sides[side].mills < MILL_CAP;
  if (action === "Fortify") return (getFortifyTarget(match, side).fort?.hp ?? 0) <= FORT_HP / 2;
  return true;
}

export function canOrder(match: Match, side: SideId, action: OrderKind): boolean {
  return !match.result
    && hasRoomForOrder(match, side, action)
    && match.sides[side].supply >= getOrderCost(match, side, action);
}

function trainUnit(match: Match, side: SideId, kind: UnitKind): void {
  const stats = UNIT_STATS[kind];
  const position = match.sides[side].position;
  match.units.push({
    id: match.nextUnitId,
    side,
    type: kind,
    position,
    hp: stats.hp,
    maxHp: stats.hp,
    armor: stats.armor,
    attackCooldown: 0,
  });
  match.events.push({ type: "spawn", side, unitId: match.nextUnitId, unitType: kind, position });
  match.nextUnitId += 1;
}

function applyOrder(match: Match, side: SideId, action: OrderKind): void {
  match.sides[side].supply = spendSupply(match.sides[side].supply, getOrderCost(match, side, action));
  if (action === "Mill") {
    match.sides[side].mills += 1;
    match.events.push({ type: "mill", side, count: match.sides[side].mills });
  } else if (action === "Skirmisher" || action === "Vanguard") {
    trainUnit(match, side, action);
  } else {
    const target = getFortifyTarget(match, side);
    target.fort = { position: target.position, hp: FORT_HP, maxHp: FORT_HP, turretCooldown: 0 };
    match.events.push({ type: "fortify", side, position: target.position });
  }
}

function cloneFort(fort: Fort | null): Fort | null {
  return fort ? { ...fort } : null;
}

function cloneSide(side: SideState): SideState {
  return { ...side, fort: cloneFort(side.fort) };
}

function cloneMatch(match: Match): Match {
  return {
    ...match,
    events: [],
    sides: {
      player: cloneSide(match.sides.player),
      enemy: cloneSide(match.sides.enemy),
    },
    flags: match.flags.map(flag => ({
      ...flag,
      capture: flag.capture ? { ...flag.capture } : null,
      fort: cloneFort(flag.fort),
    })),
    units: match.units.map(unit => ({ ...unit })),
    commander: { ...match.commander },
  };
}

export function order(match: Match, side: SideId, action: OrderKind): Match {
  if (!canOrder(match, side, action)) return match;
  const next = cloneMatch(match);
  applyOrder(next, side, action);
  next.peakIncome = Math.max(next.peakIncome, getIncome(next, "player"));
  return next;
}

function isInCaptureRange(flag: MilepostFlag, unit: Unit): boolean {
  return Math.abs(flag.position - unit.position) <= CAPTURE_RADIUS;
}

function nearbyFlag(match: Match, unit: Unit): MilepostFlag | undefined {
  return match.flags.find(flag => isInCaptureRange(flag, unit));
}

type Targetable =
  | { kind: "fort"; side: SideId; entity: Fort }
  | { kind: "unit"; side: SideId; entity: Unit }
  | { kind: "stronghold"; side: SideId; entity: SideState };

interface PendingDamage {
  side: SideId;
  entity: Fort | Unit | SideState;
  unitId?: number;
  stronghold: boolean;
  amount: number;
  splash: boolean;
  sourcePosition?: number;
}

function closestTarget(sourcePosition: number, targets: readonly Targetable[], range: number): Targetable | null {
  let closest: Targetable | null = null;
  let bestDistance = Infinity;
  for (const target of targets) {
    const distance = Math.abs(sourcePosition - target.entity.position);
    if (distance <= range && distance < bestDistance) {
      closest = target;
      bestDistance = distance;
    }
  }
  return closest;
}

function closestUnit(sourcePosition: number, units: readonly Unit[], range: number): Unit | null {
  let closest: Unit | null = null;
  let bestDistance = Infinity;
  for (const unit of units) {
    const distance = Math.abs(sourcePosition - unit.position);
    if (distance <= range && distance < bestDistance) {
      closest = unit;
      bestDistance = distance;
    }
  }
  return closest;
}

function stepLane(match: Match): void {
  const forces: Record<SideId, Unit[]> = { player: [], enemy: [] };
  const forts: Record<SideId, Fort[]> = { player: [], enemy: [] };

  for (const unit of match.units) {
    if (unit.attackCooldown > 0) unit.attackCooldown -= 1;
    forces[unit.side].push(unit);
  }
  for (const flag of match.flags) {
    if (flag.fort && flag.owner) {
      if (flag.fort.turretCooldown > 0) flag.fort.turretCooldown -= 1;
      forts[flag.owner].push(flag.fort);
    }
  }
  for (const side of SIDES) {
    const fort = match.sides[side].fort;
    if (fort) {
      if (fort.turretCooldown > 0) fort.turretCooldown -= 1;
      forts[side].push(fort);
    }
  }

  const damage = new Map<Fort | Unit | SideState, PendingDamage>();
  const movement = new Map<Unit, number>();

  const recordDamage = (
    entity: Fort | Unit | SideState,
    side: SideId,
    amount: number,
    options: { unitId?: number; stronghold: boolean; splash?: boolean; sourcePosition?: number },
  ) => {
    const existing = damage.get(entity);
    if (existing) {
      existing.amount += amount;
      if (options.splash) existing.splash = true;
    } else {
      damage.set(entity, {
        side,
        entity,
        unitId: options.unitId,
        stronghold: options.stronghold,
        amount,
        splash: Boolean(options.splash),
        sourcePosition: options.sourcePosition,
      });
    }
  };

  const meleeHit = (target: Unit, rawAmount: number, sourcePosition: number, splash = false) => {
    const mitigated = Math.max(1, rawAmount - target.armor);
    recordDamage(target, target.side, mitigated, {
      unitId: target.id,
      stronghold: false,
      splash,
      sourcePosition,
    });
  };

  for (const side of SIDES) {
    const opponent: SideId = side === "player" ? "enemy" : "player";
    const goal = match.sides[opponent];
    // Prefer a barricade over the Base/Keep behind it when both sit at the same position.
    const targets: Targetable[] = [
      ...forts[opponent].map(entity => ({ kind: "fort" as const, side: opponent, entity })),
      ...forces[opponent].map(entity => ({ kind: "unit" as const, side: opponent, entity })),
      { kind: "stronghold" as const, side: opponent, entity: goal },
    ];

    for (const unit of forces[side]) {
      const stats = UNIT_STATS[unit.type];
      const target = closestTarget(unit.position, targets, MELEE_RANGE);
      if (target) {
        if (unit.attackCooldown === 0) {
          if (target.kind === "unit") {
            meleeHit(target.entity, stats.damage, unit.position);
            if (stats.splash > 0) {
              for (const other of forces[opponent]) {
                if (other !== target.entity && Math.abs(other.position - unit.position) <= MELEE_RANGE) {
                  meleeHit(other, stats.splash, unit.position, true);
                }
              }
            }
          } else {
            recordDamage(target.entity, target.side, stats.siege, {
              stronghold: target.kind === "stronghold",
              sourcePosition: unit.position,
            });
          }
          unit.attackCooldown = ATTACK_INTERVAL_TICKS;
        }
      } else {
        const flag = nearbyFlag(match, unit);
        const destination = flag && flag.owner !== side ? flag.position : goal.position;
        const step = stats.speed / TICKS_PER_SECOND;
        const distance = destination - unit.position;
        movement.set(unit, unit.position + Math.sign(distance) * Math.min(Math.abs(distance), step));
      }
    }

    for (const fort of forts[side]) {
      if (fort.turretCooldown > 0) continue;
      const target = closestUnit(fort.position, forces[opponent], TURRET_RANGE);
      if (target) {
        const amount = target.type === "Skirmisher" ? 6 : 3;
        recordDamage(target, opponent, amount, {
          unitId: target.id,
          stronghold: false,
          sourcePosition: fort.position,
        });
        match.events.push({
          type: "turret",
          side,
          from: fort.position,
          to: target.position,
          targetId: target.id,
        });
        fort.turretCooldown = ATTACK_INTERVAL_TICKS;
      }
    }
  }

  for (const [unit, position] of movement) unit.position = position;

  for (const entry of damage.values()) {
    entry.entity.hp = Math.max(0, entry.entity.hp - entry.amount);
    match.events.push({
      type: "hit",
      side: entry.side,
      position: entry.entity.position,
      unitId: entry.unitId,
      stronghold: entry.stronghold,
      splash: entry.splash || undefined,
      amount: entry.amount,
      sourcePosition: entry.sourcePosition,
    });
  }

  const survivors: Unit[] = [];
  for (const unit of match.units) {
    if (unit.hp > 0) {
      survivors.push(unit);
    } else {
      match.events.push({ type: "unit-down", side: unit.side, unitType: unit.type, position: unit.position });
    }
  }
  match.units = survivors;

  for (const flag of match.flags) {
    if (flag.fort && flag.fort.hp === 0) {
      const owner = flag.owner ?? "player";
      flag.fort = null;
      match.events.push({ type: "barricade-break", side: owner, position: flag.position });
    }
  }
  for (const side of SIDES) {
    const fort = match.sides[side].fort;
    if (fort && fort.hp === 0) {
      match.sides[side].fort = null;
      match.events.push({ type: "barricade-break", side, position: match.sides[side].position });
    }
  }

  if (match.sides.player.hp === 0) match.result = "loss";
  else if (match.sides.enemy.hp === 0) match.result = "win";
}

function captureFlags(match: Match): void {
  for (const flag of match.flags) {
    const strength: Record<SideId, number> = { player: 0, enemy: 0 };
    for (const unit of match.units) {
      if (isInCaptureRange(flag, unit)) {
        strength[unit.side] = Math.max(strength[unit.side], UNIT_STATS[unit.type].capture);
      }
    }
    const claimant: SideId | null = strength.player && !strength.enemy
      ? "player"
      : strength.enemy && !strength.player
        ? "enemy"
        : null;
    if (!claimant || claimant === flag.owner || flag.fort) {
      flag.capture = null;
      continue;
    }
    const previous = flag.capture?.side === claimant ? flag.capture.progress : 0;
    const progress = previous + strength[claimant];
    if (progress >= CAPTURE_GOAL) {
      flag.owner = claimant;
      flag.capture = null;
      match.events.push({ type: "capture", side: claimant, flagIndex: flag.index, position: flag.position });
    } else {
      flag.capture = { side: claimant, progress };
    }
  }
}

const COMMANDER_STYLE_MAP: Readonly<Record<CommanderTendency, CommanderStyle>> = {
  Rush: COMMANDER_STYLES[0],
  Boom: COMMANDER_STYLES[1],
  Turtle: COMMANDER_STYLES[2],
};

function stepCommander(match: Match): void {
  const commander = match.commander;
  if (match.tick < commander.nextDecision) return;
  const random = createRandom(`${match.seed}:${match.tick}`);
  if (!commander.pending || !hasRoomForOrder(match, "enemy", commander.pending)) {
    const { opening, preferences } = COMMANDER_STYLE_MAP[commander.tendency];
    const options = preferences.filter(action => hasRoomForOrder(match, "enemy", action));
    commander.pending = opening[commander.purchases] ?? random.pick(options);
  }
  if (canOrder(match, "enemy", commander.pending)) {
    applyOrder(match, "enemy", commander.pending);
    commander.purchases += 1;
    commander.pending = null;
    commander.nextDecision = match.tick + random.nextInt(20, 32) * ATTACK_INTERVAL_TICKS;
  }
}

export function getRunSummary(match: Match): RunSummary {
  const seconds = match.tick / TICKS_PER_SECOND;
  const flagsHeld = match.flags.filter(flag => flag.owner === "player").length;
  const victoryPoints = match.result === "win" ? 1000 + Math.max(0, 600 - Math.floor(seconds * 8)) : 0;
  return {
    seconds,
    peakIncome: match.peakIncome,
    flagsHeld,
    score: victoryPoints + match.peakIncome * 40 + flagsHeld * 100,
    commanderTendency: match.commander.tendency,
  };
}

export function formatShareMetrics(match: Match): string[] {
  const summary = getRunSummary(match);
  return [
    match.result === "win" ? "Victory" : "Defeat",
    `Elapsed time: ${summary.seconds.toFixed(1)} s`,
    `Peak Supply/sec: ${summary.peakIncome}`,
    `Flags held: ${summary.flagsHeld}`,
    `Commander: ${summary.commanderTendency}`,
    `Total score: ${summary.score}`,
  ];
}

export function advanceMatch(match: Match): Match {
  if (match.result) return match;
  const next = cloneMatch(match);
  next.tick += 1;
  for (const side of SIDES) {
    next.sides[side].supply = addSupply(next.sides[side].supply, getIncome(next, side));
  }
  stepLane(next);
  if (!next.result) {
    captureFlags(next);
    stepCommander(next);
  }
  next.peakIncome = Math.max(next.peakIncome, getIncome(next, "player"));
  return next;
}
