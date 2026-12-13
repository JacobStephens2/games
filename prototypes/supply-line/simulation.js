import { createRandom } from "../shared/seed.js";

export const TICK_MS = 100;
export const SUPPLY_CAP = 160;
const SIDES = ["player", "enemy"];
const TICKS_PER_SECOND = 1000 / TICK_MS;
const MILL_CAP = 3;
const BASE_INCOME = 3;
const CAPTURE_RADIUS = 0.032;
const MELEE_RANGE = 0.04;
export const CAPTURE_GOAL = 16;

const ORDER_RULES = {
  Mill: {
    cost: (match, side) => 40 + match.sides[side].mills * 20,
    canPlace: (match, side) => match.sides[side].mills < MILL_CAP,
    place(match, side) {
      match.sides[side].mills += 1;
    },
  },
  Skirmisher: { cost: () => 25, place: trainUnit, hp: 34, speed: 0.14, capture: 2, damage: 2, siege: 2 },
  Vanguard: {
    cost: () => 55, place: trainUnit, hp: 108, speed: 0.085, capture: 1, damage: 4, siege: 7, splash: 1, armor: 0.5,
  },
  Fortify: {
    cost: () => 35,
    canPlace: (match, side) => (getFortifyTarget(match, side).fort?.hp ?? 0) <= FORT_HP / 2,
    place(match, side) {
      const target = getFortifyTarget(match, side);
      target.fort = { position: target.position, hp: FORT_HP, maxHp: FORT_HP };
      match.events.push({ type: "fortify" });
    },
  },
};
const FORT_HP = 110;
const COMMANDER_STYLES = [
  { opening: ["Skirmisher", "Skirmisher"], preferences: ["Skirmisher", "Skirmisher", "Vanguard", "Fortify"] },
  { opening: ["Mill", "Mill"], preferences: ["Mill", "Skirmisher", "Vanguard", "Vanguard", "Fortify"] },
  { opening: ["Fortify", "Vanguard"], preferences: ["Fortify", "Vanguard", "Vanguard", "Skirmisher", "Mill"] },
  { opening: ["Vanguard", "Skirmisher"], preferences: ["Vanguard", "Vanguard", "Skirmisher", "Skirmisher", "Mill", "Fortify"] },
];

function createSide(position) {
  return { supply: 90, mills: 0, position, hp: 240, maxHp: 240, fort: null };
}

export function createMatch(seed) {
  const random = createRandom(seed);
  return {
    seed,
    tick: 0,
    result: null,
    peakIncome: BASE_INCOME,
    events: [],
    sides: { player: createSide(0), enemy: createSide(1) },
    flags: [0.25, 0.5, 0.75].map((position) => ({ position, owner: null, capture: null, fort: null })),
    units: [],
    nextUnitId: 1,
    commander: {
      style: random.int(0, COMMANDER_STYLES.length - 1),
      nextDecision: random.int(12, 19),
      purchases: 0,
      pending: null,
    },
  };
}

export function getIncome(match, side) {
  const held = match.flags.filter((flag) => flag.owner === side).length;
  return BASE_INCOME + match.sides[side].mills * 2.5 + held * 2;
}

export function getRunSummary(match) {
  const seconds = match.tick / TICKS_PER_SECOND;
  const flagsHeld = match.flags.filter((flag) => flag.owner === "player").length;
  const victoryPoints = match.result === "win" ? 1000 + Math.max(0, 600 - Math.floor(seconds * 8)) : 0;
  return {
    seconds,
    peakIncome: match.peakIncome,
    flagsHeld,
    score: victoryPoints + match.peakIncome * 40 + flagsHeld * 100,
  };
}

export function getOrderCost(match, side, action) {
  return orderRule(action)?.cost(match, side) ?? Infinity;
}

function getFortifyTarget(match, side) {
  const held = (flag) => flag.owner === side;
  const forward = side === "player" ? match.flags.findLast(held) : match.flags.find(held);
  return forward ?? match.sides[side];
}

function orderRule(action) {
  return Object.hasOwn(ORDER_RULES, action) ? ORDER_RULES[action] : null;
}

function hasRoomForOrder(match, side, action) {
  const rule = orderRule(action);
  return rule !== null && (rule.canPlace?.(match, side) ?? true);
}

export function canOrder(match, side, action) {
  return !match.result && hasRoomForOrder(match, side, action)
    && match.sides[side].supply >= getOrderCost(match, side, action);
}

function applyOrder(match, side, action) {
  const orderingSide = match.sides[side];
  orderingSide.supply = Math.round((orderingSide.supply - getOrderCost(match, side, action)) * 100) / 100;
  ORDER_RULES[action].place(match, side, action);
}

function trainUnit(match, side, action) {
  const { hp } = ORDER_RULES[action];
  match.units.push({ id: match.nextUnitId, side, type: action, position: match.sides[side].position, hp, maxHp: hp });
  match.events.push({ type: "spawn" });
  match.nextUnitId += 1;
}

export function order(match, side, action) {
  if (!canOrder(match, side, action)) return match;
  const next = structuredClone(match);
  next.events = [];
  applyOrder(next, side, action);
  next.peakIncome = Math.max(next.peakIncome, getIncome(next, "player"));
  return next;
}

function isInCaptureRange(flag, unit) {
  return Math.abs(flag.position - unit.position) <= CAPTURE_RADIUS;
}

function nearbyFlag(match, unit) {
  return match.flags.find((flag) => isInCaptureRange(flag, unit));
}

function stepLane(match) {
  const forces = { player: [], enemy: [] };
  const forts = { player: [], enemy: [] };
  for (const unit of match.units) forces[unit.side].push(unit);
  for (const flag of match.flags) {
    if (flag.fort) forts[flag.owner].push(flag.fort);
  }
  for (const side of SIDES) {
    if (match.sides[side].fort) forts[side].push(match.sides[side].fort);
  }

  const damage = new Map();
  const movement = new Map();
  const attack = (target, amount) => damage.set(target, (damage.get(target) ?? 0) + amount);
  const meleeAttack = (target, amount) => attack(target, Math.max(1, amount - (ORDER_RULES[target.type].armor ?? 0)));
  for (const side of SIDES) {
    const opponent = side === "player" ? "enemy" : "player";
    const goal = match.sides[opponent];
    // Prefer a barricade to the keep/base behind it when both sit at the same position.
    const targets = [...forts[opponent], ...forces[opponent], goal];
    for (const unit of forces[side]) {
      const stats = ORDER_RULES[unit.type];
      const target = closestInRange(unit, targets, MELEE_RANGE);
      if (target) {
        if (target.type) meleeAttack(target, stats.damage);
        else attack(target, stats.siege);
        if (target.type && stats.splash) {
          for (const enemy of forces[opponent]) {
            if (enemy !== target && Math.abs(enemy.position - unit.position) <= MELEE_RANGE) {
              meleeAttack(enemy, stats.splash);
            }
          }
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
      const target = closestInRange(fort, forces[opponent], 0.14);
      if (target) {
        attack(target, target.type === "Skirmisher" ? 6 : 3);
        match.events.push({ type: "turret", side, from: fort.position, to: target.position });
      }
    }
  }

  for (const [unit, position] of movement) unit.position = position;
  for (const [target, amount] of damage) {
    target.hp = Math.max(0, target.hp - amount);
    const stronghold = target === match.sides.player || target === match.sides.enemy;
    match.events.push({ type: "hit", position: target.position, unitId: target.id, stronghold });
  }
  match.units = match.units.filter((unit) => unit.hp > 0);
  for (const site of [...match.flags, ...Object.values(match.sides)]) {
    if (site.fort?.hp !== 0) continue;
    site.fort = null;
    match.events.push({ type: "barricade-break" });
  }
  if (match.sides.player.hp === 0) match.result = "loss";
  else if (match.sides.enemy.hp === 0) match.result = "win";
}

function closestInRange(source, targets, range) {
  let closest = null;
  for (const target of targets) {
    const distance = Math.abs(source.position - target.position);
    if (distance <= range && (closest === null || distance < Math.abs(source.position - closest.position))) {
      closest = target;
    }
  }
  return closest;
}

function captureFlags(match) {
  for (const flag of match.flags) {
    const strength = { player: 0, enemy: 0 };
    for (const unit of match.units) {
      if (isInCaptureRange(flag, unit)) {
        strength[unit.side] = Math.max(strength[unit.side], ORDER_RULES[unit.type].capture);
      }
    }
    const claimant = strength.player && !strength.enemy ? "player"
      : strength.enemy && !strength.player ? "enemy" : null;
    if (!claimant || claimant === flag.owner || flag.fort) {
      flag.capture = null;
      continue;
    }
    const previous = flag.capture?.side === claimant ? flag.capture.progress : 0;
    const progress = previous + strength[claimant];
    if (progress >= CAPTURE_GOAL) {
      flag.owner = claimant;
      flag.capture = null;
      match.events.push({ type: "capture" });
    } else {
      flag.capture = { side: claimant, progress };
    }
  }
}

function stepCommander(match) {
  const commander = match.commander;
  if (match.tick < commander.nextDecision) return;
  const random = createRandom(`${match.seed}:${match.tick}`);
  if (!commander.pending || !hasRoomForOrder(match, "enemy", commander.pending)) {
    const { opening, preferences } = COMMANDER_STYLES[commander.style];
    const options = preferences.filter((action) => hasRoomForOrder(match, "enemy", action));
    commander.pending = opening[commander.purchases] ?? options[random.int(0, options.length - 1)];
  }
  if (canOrder(match, "enemy", commander.pending)) {
    applyOrder(match, "enemy", commander.pending);
    commander.purchases += 1;
    commander.pending = null;
    commander.nextDecision = match.tick + random.int(20, 32);
  }
}

export function advanceMatch(match) {
  if (match.result) return match;
  const next = structuredClone(match);
  next.events = [];
  next.tick += 1;
  for (const side of SIDES) {
    const supply = next.sides[side].supply + getIncome(next, side) / TICKS_PER_SECOND;
    next.sides[side].supply = Math.min(SUPPLY_CAP, Math.round(supply * 100) / 100);
  }
  stepLane(next);
  if (!next.result) {
    captureFlags(next);
    stepCommander(next);
  }
  next.peakIncome = Math.max(next.peakIncome, getIncome(next, "player"));
  return next;
}
