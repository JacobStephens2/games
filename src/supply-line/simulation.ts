import { isRemix } from "../kit/remix";
import { createRandom } from "../kit/seed";
import { stepsPerSecond } from "../kit/timestep";

export const TICKS_PER_SECOND = stepsPerSecond;
export const SUPPLY_CAP = 160;
export const MILL_CAP = 3;
export const BASE_INCOME = 3;
export const MILL_INCOME = 2.5;
export const FLAG_INCOME = 2;
export const FORT_HP = 110;
export const STRONGHOLD_HP = 240;
export const CAPTURE_RADIUS = 0.032;
export const MELEE_RANGE = 0.04;
export const TURRET_RANGE = 0.14;
export const CAPTURE_GOAL = 96;
export const ATTACK_INTERVAL_TICKS = 6;

const COMMANDER_CADENCE_TICKS = 6;
/** Share of the commander's purchases that answer the lane. The rest follow its Tendency's habits. */
const SCOUT_CHANCE = 0.8;
/** The commander answers with Fortify once a player unit is this far up the lane, past the first Milepost Flag. */
const SCOUT_LINE = 0.35;
/** Fortify comes too late once player units worth this much Supply are this close to where it would stand. */
const OVERRUN_WORTH = 20;
const OVERRUN_RADIUS = 0.06;
const SUPPLY_SCALE = 120;
const SIDES: readonly SideId[] = ["player", "enemy"];

export type SideId = "player" | "enemy";
export type OrderKind = "Mill" | "Skirmisher" | "Vanguard" | "Fortify";
export type UnitKind = "Skirmisher" | "Vanguard";
export type CommanderTendency = "Rush" | "Boom" | "Turtle";
export type RunResult = "win" | "loss";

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
  /** Whether the next purchase answers the lane. */
  scouting: boolean;
}

export type SimEvent =
  | { type: "mill"; side: SideId }
  | { type: "spawn"; side: SideId; unitType: UnitKind }
  | { type: "fortify"; side: SideId; position: number }
  | { type: "capture"; side: SideId; position: number }
  | { type: "turret"; side: SideId; from: number; to: number }
  | { type: "hit"; side: SideId; position: number; unitId?: number; stronghold: boolean; splash?: boolean }
  | { type: "unit-down"; side: SideId; unitType: UnitKind; position: number }
  | { type: "barricade-break"; side: SideId; position: number };

export interface Run {
  seed: string;
  tick: number;
  result: RunResult | null;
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

interface OrderRule {
  cost(run: Run, side: SideId): number;
  hasRoom(run: Run, side: SideId): boolean;
  apply(run: Run, side: SideId): void;
}

interface CommanderStyle {
  tendency: CommanderTendency;
  opening: readonly OrderKind[];
  preferences: readonly OrderKind[];
}

const COMMANDER_STYLES: readonly CommanderStyle[] = [
  { tendency: "Rush", opening: ["Skirmisher", "Skirmisher", "Fortify"], preferences: ["Skirmisher", "Skirmisher", "Vanguard", "Fortify"] },
  { tendency: "Boom", opening: ["Mill", "Mill"], preferences: ["Mill", "Skirmisher", "Vanguard", "Vanguard", "Fortify"] },
  { tendency: "Turtle", opening: ["Skirmisher", "Fortify", "Vanguard"], preferences: ["Fortify", "Vanguard", "Vanguard", "Skirmisher", "Mill"] },
];

const COMMANDER_STYLE_MAP: Readonly<Record<CommanderTendency, CommanderStyle>> = {
  Rush: COMMANDER_STYLES[0],
  Boom: COMMANDER_STYLES[1],
  Turtle: COMMANDER_STYLES[2],
};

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

export function getFortifyTarget(run: Run, side: SideId): MilepostFlag | SideState {
  if (side === "player") {
    for (let i = run.flags.length - 1; i >= 0; i -= 1) {
      if (run.flags[i].owner === side) return run.flags[i];
    }
    return run.sides[side];
  }
  return run.flags.find(flag => flag.owner === side) ?? run.sides[side];
}

function trainUnit(run: Run, side: SideId, kind: UnitKind): void {
  const stats = UNIT_STATS[kind];
  run.units.push({
    id: run.nextUnitId,
    side,
    type: kind,
    position: run.sides[side].position,
    hp: stats.hp,
    maxHp: stats.hp,
    armor: stats.armor,
    attackCooldown: 0,
  });
  run.events.push({ type: "spawn", side, unitType: kind });
  run.nextUnitId += 1;
}

const ORDER_RULES: Readonly<Record<OrderKind, OrderRule>> = {
  Mill: {
    cost: (run, side) => 40 + run.sides[side].mills * 20,
    hasRoom: (run, side) => run.sides[side].mills < MILL_CAP,
    apply(run, side) {
      run.sides[side].mills += 1;
      run.events.push({ type: "mill", side });
    },
  },
  Skirmisher: {
    cost: () => UNIT_STATS.Skirmisher.cost,
    hasRoom: () => true,
    apply: (run, side) => trainUnit(run, side, "Skirmisher"),
  },
  Vanguard: {
    cost: () => UNIT_STATS.Vanguard.cost,
    hasRoom: () => true,
    apply: (run, side) => trainUnit(run, side, "Vanguard"),
  },
  Fortify: {
    cost: () => 35,
    hasRoom: (run, side) => (getFortifyTarget(run, side).fort?.hp ?? 0) <= FORT_HP / 2,
    apply(run, side) {
      const target = getFortifyTarget(run, side);
      target.fort = { position: target.position, hp: FORT_HP, maxHp: FORT_HP, turretCooldown: 0 };
      run.events.push({ type: "fortify", side, position: target.position });
    },
  },
};

export function createRun(seed: string): Run {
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
      nextDecision: random.nextInt(12, 19) * COMMANDER_CADENCE_TICKS,
      purchases: 0,
      pending: null,
      scouting: random.nextFloat() < SCOUT_CHANCE,
    },
  };
}

export function getIncome(run: Run, side: SideId): number {
  const held = run.flags.filter(flag => flag.owner === side).length;
  return BASE_INCOME + run.sides[side].mills * MILL_INCOME + held * FLAG_INCOME;
}

export function catchUpDiscount(run: Run, side: SideId, action: OrderKind): number {
  if ((action !== "Mill" && action !== "Fortify") || !isRemix(run.seed)) return 0;
  return !run.flags.some(flag => flag.owner === side) && run.flags.some(flag => flag.owner) ? 15 : 0;
}

export function getOrderCost(run: Run, side: SideId, action: OrderKind): number {
  return ORDER_RULES[action].cost(run, side) - catchUpDiscount(run, side, action);
}

/** Estimated seconds until this order is affordable at the current income. */
export function orderWait(run: Run, side: SideId, action: OrderKind): number {
  if (run.result || !ORDER_RULES[action].hasRoom(run, side)) return 0;
  const short = getOrderCost(run, side, action) - run.sides[side].supply;
  return Math.max(0, Math.ceil(short / getIncome(run, side)));
}

export function canOrder(run: Run, side: SideId, action: OrderKind): boolean {
  return !run.result
    && ORDER_RULES[action].hasRoom(run, side)
    && run.sides[side].supply >= getOrderCost(run, side, action);
}

function applyOrder(run: Run, side: SideId, action: OrderKind): void {
  const rule = ORDER_RULES[action];
  run.sides[side].supply = spendSupply(run.sides[side].supply, getOrderCost(run, side, action));
  rule.apply(run, side);
}

function cloneFort(fort: Fort | null): Fort | null {
  return fort ? { ...fort } : null;
}

function cloneSide(side: SideState): SideState {
  return { ...side, fort: cloneFort(side.fort) };
}

function cloneRun(run: Run): Run {
  return {
    ...run,
    events: [],
    sides: {
      player: cloneSide(run.sides.player),
      enemy: cloneSide(run.sides.enemy),
    },
    flags: run.flags.map(flag => ({
      ...flag,
      capture: flag.capture ? { ...flag.capture } : null,
      fort: cloneFort(flag.fort),
    })),
    units: run.units.map(unit => ({ ...unit })),
    commander: { ...run.commander },
  };
}

export function order(run: Run, side: SideId, action: OrderKind): Run {
  if (!canOrder(run, side, action)) return run;
  const next = cloneRun(run);
  applyOrder(next, side, action);
  next.peakIncome = Math.max(next.peakIncome, getIncome(next, "player"));
  return next;
}

export function formatFlagStatus(flag: MilepostFlag, options: { includeFort?: boolean } = {}): string {
  const ownerLabel = flag.owner === null ? "Neutral" : flag.owner === "player" ? "Player" : "Enemy";
  if (options.includeFort && flag.fort) return `${ownerLabel} · Fort`;
  if (flag.capture) {
    const pct = Math.floor((100 * flag.capture.progress) / CAPTURE_GOAL);
    return `${flag.capture.side === "player" ? "You" : "Foe"} ${pct}%`;
  }
  return ownerLabel;
}

function isInCaptureRange(flag: MilepostFlag, unit: Unit): boolean {
  return Math.abs(flag.position - unit.position) <= CAPTURE_RADIUS;
}

function nearbyFlag(run: Run, unit: Unit): MilepostFlag | undefined {
  return run.flags.find(flag => isInCaptureRange(flag, unit));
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
}

function closestInRange<T>(
  sourcePosition: number,
  items: readonly T[],
  range: number,
  positionOf: (item: T) => number,
): T | null {
  let closest: T | null = null;
  let bestDistance = Infinity;
  for (const item of items) {
    const distance = Math.abs(sourcePosition - positionOf(item));
    if (distance <= range && distance < bestDistance) {
      closest = item;
      bestDistance = distance;
    }
  }
  return closest;
}

function stepLane(run: Run): void {
  const forces: Record<SideId, Unit[]> = { player: [], enemy: [] };
  const forts: Record<SideId, Fort[]> = { player: [], enemy: [] };

  for (const unit of run.units) {
    if (unit.attackCooldown > 0) unit.attackCooldown -= 1;
    forces[unit.side].push(unit);
  }
  for (const flag of run.flags) {
    if (flag.fort && flag.owner) {
      if (flag.fort.turretCooldown > 0) flag.fort.turretCooldown -= 1;
      forts[flag.owner].push(flag.fort);
    }
  }
  for (const side of SIDES) {
    const fort = run.sides[side].fort;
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
    options: { unitId?: number; stronghold: boolean; splash?: boolean },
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
      });
    }
  };

  const meleeHit = (target: Unit, rawAmount: number, splash = false) => {
    const mitigated = Math.max(1, rawAmount - target.armor);
    recordDamage(target, target.side, mitigated, { unitId: target.id, stronghold: false, splash });
  };

  for (const side of SIDES) {
    const opponent: SideId = side === "player" ? "enemy" : "player";
    const goal = run.sides[opponent];
    // Prefer a barricade over the Base/Keep behind it when both sit at the same position.
    const targets: Targetable[] = [
      ...forts[opponent].map(entity => ({ kind: "fort" as const, side: opponent, entity })),
      ...forces[opponent].map(entity => ({ kind: "unit" as const, side: opponent, entity })),
      { kind: "stronghold" as const, side: opponent, entity: goal },
    ];

    for (const unit of forces[side]) {
      const stats = UNIT_STATS[unit.type];
      const target = closestInRange(unit.position, targets, MELEE_RANGE, item => item.entity.position);
      if (target) {
        if (unit.attackCooldown === 0) {
          if (target.kind === "unit") {
            meleeHit(target.entity, stats.damage);
            if (stats.splash > 0) {
              for (const other of forces[opponent]) {
                if (other !== target.entity && Math.abs(other.position - unit.position) <= MELEE_RANGE) {
                  meleeHit(other, stats.splash, true);
                }
              }
            }
          } else {
            recordDamage(target.entity, target.side, stats.siege, { stronghold: target.kind === "stronghold" });
          }
          unit.attackCooldown = ATTACK_INTERVAL_TICKS;
        }
      } else {
        const flag = nearbyFlag(run, unit);
        const destination = flag && flag.owner !== side ? flag.position : goal.position;
        const step = stats.speed / TICKS_PER_SECOND;
        const distance = destination - unit.position;
        movement.set(unit, unit.position + Math.sign(distance) * Math.min(Math.abs(distance), step));
      }
    }

    for (const fort of forts[side]) {
      if (fort.turretCooldown > 0) continue;
      const target = closestInRange(fort.position, forces[opponent], TURRET_RANGE, unit => unit.position);
      if (target) {
        const amount = target.type === "Skirmisher" ? 6 : 3;
        recordDamage(target, opponent, amount, { unitId: target.id, stronghold: false });
        run.events.push({ type: "turret", side, from: fort.position, to: target.position });
        fort.turretCooldown = ATTACK_INTERVAL_TICKS;
      }
    }
  }

  for (const [unit, position] of movement) unit.position = position;

  for (const entry of damage.values()) {
    entry.entity.hp = Math.max(0, entry.entity.hp - entry.amount);
    run.events.push({
      type: "hit",
      side: entry.side,
      position: entry.entity.position,
      unitId: entry.unitId,
      stronghold: entry.stronghold,
      splash: entry.splash || undefined,
    });
  }

  const survivors: Unit[] = [];
  for (const unit of run.units) {
    if (unit.hp > 0) {
      survivors.push(unit);
    } else {
      run.events.push({ type: "unit-down", side: unit.side, unitType: unit.type, position: unit.position });
    }
  }
  run.units = survivors;

  for (const flag of run.flags) {
    if (flag.fort && flag.fort.hp === 0) {
      const owner = flag.owner ?? "player";
      flag.fort = null;
      run.events.push({ type: "barricade-break", side: owner, position: flag.position });
    }
  }
  for (const side of SIDES) {
    const fort = run.sides[side].fort;
    if (fort && fort.hp === 0) {
      run.sides[side].fort = null;
      run.events.push({ type: "barricade-break", side, position: run.sides[side].position });
    }
  }

  if (run.sides.player.hp === 0) run.result = "loss";
  else if (run.sides.enemy.hp === 0) run.result = "win";
}

function captureFlags(run: Run): void {
  for (const flag of run.flags) {
    const strength: Record<SideId, number> = { player: 0, enemy: 0 };
    for (const unit of run.units) {
      if (isInCaptureRange(flag, unit)) {
        const rate = unit.type === "Vanguard" && isRemix(run.seed) ? 0.5 : UNIT_STATS[unit.type].capture;
        strength[unit.side] = Math.max(strength[unit.side], rate);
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
      run.events.push({ type: "capture", side: claimant, position: flag.position });
    } else {
      flag.capture = { side: claimant, progress };
    }
  }
}

/** What the lane calls for: Fortify ahead of a player's advance, Vanguards while outmatched. */
function scoutLane(run: Run): OrderKind | null {
  const strength: Record<SideId, number> = { player: 0, enemy: 0 };
  const fortifyAt = getFortifyTarget(run, "enemy").position;
  let advancing = false;
  let overrun = 0;
  for (const unit of run.units) {
    const worth = UNIT_STATS[unit.type].cost * unit.hp / unit.maxHp;
    strength[unit.side] += worth;
    if (unit.side === "enemy") continue;
    if (unit.position >= SCOUT_LINE) advancing = true;
    if (unit.position >= fortifyAt - OVERRUN_RADIUS) overrun += worth;
  }
  if (advancing && overrun < OVERRUN_WORTH && ORDER_RULES.Fortify.hasRoom(run, "enemy")) return "Fortify";
  return strength.player > strength.enemy ? "Vanguard" : null;
}

function stepCommander(run: Run): void {
  const commander = run.commander;
  if (run.tick < commander.nextDecision) return;
  const random = createRandom(`${run.seed}:${run.tick}`);
  const { opening, preferences } = COMMANDER_STYLE_MAP[commander.tendency];
  commander.pending = opening[commander.purchases]
    ?? (commander.scouting ? scoutLane(run) : null)
    ?? commander.pending;
  if (!commander.pending || !ORDER_RULES[commander.pending].hasRoom(run, "enemy")) {
    commander.pending = random.pick(preferences.filter(action => ORDER_RULES[action].hasRoom(run, "enemy")));
  }
  if (canOrder(run, "enemy", commander.pending)) {
    applyOrder(run, "enemy", commander.pending);
    commander.purchases += 1;
    commander.pending = null;
    commander.scouting = random.nextFloat() < SCOUT_CHANCE;
    commander.nextDecision = run.tick + random.nextInt(20, 32) * COMMANDER_CADENCE_TICKS;
  }
}

export function getRunSummary(run: Run): RunSummary {
  const seconds = run.tick / TICKS_PER_SECOND;
  const flagsHeld = run.flags.filter(flag => flag.owner === "player").length;
  const victoryPoints = run.result === "win" ? 1000 + Math.max(0, 600 - Math.floor(seconds * 8)) : 0;
  return {
    seconds,
    peakIncome: run.peakIncome,
    flagsHeld,
    score: victoryPoints + run.peakIncome * 40 + flagsHeld * 100,
    commanderTendency: run.commander.tendency,
  };
}

export function formatShareMetrics(run: Run): string[] {
  const summary = getRunSummary(run);
  return [
    run.result === "win" ? "Victory" : "Defeat",
    `Elapsed time: ${summary.seconds.toFixed(1)} s`,
    `Peak Supply/sec: ${summary.peakIncome}`,
    `Flags held: ${summary.flagsHeld}`,
    `Commander: ${summary.commanderTendency}`,
    `Total score: ${summary.score}`,
  ];
}

export function advanceRun(run: Run): Run {
  if (run.result) return run;
  const next = cloneRun(run);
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
