import {
  clampToWorld,
  findPath,
  hasClearLine,
  isPointPassable,
  resolvePassableTarget,
} from "./map";
import {
  type Building,
  damageForMatchup,
  distanceBetween,
  findNearestNode,
  maxHpForUnit,
  opponentOf,
  type QueuedOrder,
  type Side,
  type SkirmishState,
  type Unit,
  type UnitKind,
  UNIT_STATS,
  type Vec2,
  VILLAGER_CARRY_CAPACITY,
  VILLAGER_GATHER_RATE,
} from "./rules";

export type CombatTarget =
  | { kind: "unit"; entity: Unit }
  | { kind: "building"; entity: Building };

export function createUnit(
  id: number,
  side: Side,
  kind: UnitKind,
  pos: Vec2,
  facing: number,
  upgradeTier = 0,
): Unit {
  const stats = UNIT_STATS[kind];
  const maxHp = maxHpForUnit(kind, upgradeTier);
  return {
    id,
    side,
    kind,
    x: pos.x,
    y: pos.y,
    facing,
    radius: stats.radius,
    hp: maxHp,
    maxHp,
    cooldown: 0,
    carryKind: null,
    carryAmount: 0,
    order: { type: "idle" },
    queuedOrders: [],
    hitFlash: 0,
  };
}

export function findCombatTargetById(state: SkirmishState, enemySide: Side, targetId: number): CombatTarget | null {
  const unit = state.units.find(u => u.id === targetId && u.side === enemySide && u.hp > 0);
  if (unit) return { kind: "unit", entity: unit };
  const building = state.buildings.find(
    b => b.id === targetId && b.side === enemySide && b.status !== "footprint" && b.hp > 0,
  );
  if (building) return { kind: "building", entity: building };
  return null;
}

export function formationTargets(state: SkirmishState, count: number, center: Vec2): Vec2[] {
  const base = resolvePassableTarget(state.map, center);
  if (count <= 1) return [base];
  const cols = Math.ceil(Math.sqrt(count));
  const spacing = 26;
  const targets: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const offset = clampToWorld({
      x: base.x + (col - (cols - 1) / 2) * spacing,
      y: base.y + (row - (Math.ceil(count / cols) - 1) / 2) * spacing,
    });
    targets.push(isPointPassable(state.map, offset, 12) ? offset : base);
  }
  return targets;
}

function startOrder(state: SkirmishState, unit: Unit, order: QueuedOrder): void {
  if (order.type === "gather") {
    const node = state.nodes.find(n => n.id === order.nodeId && n.amount > 0);
    if (!node) return;
    if (unit.carryKind && unit.carryKind !== node.kind) {
      unit.carryAmount = 0;
      unit.carryKind = null;
    }
    unit.order = { ...order, phase: "toNode" };
  } else if (order.type === "attackTarget") {
    if (findCombatTargetById(state, opponentOf(unit.side), order.targetId)) unit.order = order;
  } else {
    const path = findPath(state.map, unit, order.target);
    unit.order = { ...order, target: path.at(-1) ?? order.target, path };
  }
}

export function giveOrder(state: SkirmishState, unit: Unit, order: QueuedOrder, append = false): void {
  if (append && unit.order.type !== "idle") {
    unit.queuedOrders.push(order);
    return;
  }
  unit.queuedOrders.length = 0;
  startOrder(state, unit, order);
}

function findNearestDropOff(state: SkirmishState, side: Side, from: Vec2): Building | undefined {
  let best: Building | undefined;
  let bestDist = Infinity;
  for (const building of state.buildings) {
    if (building.side !== side || building.status !== "built") continue;
    if (building.kind !== "keep" && building.kind !== "econDepot") continue;
    const dist = distanceBetween(building, from);
    if (dist < bestDist) {
      bestDist = dist;
      best = building;
    }
  }
  return best;
}

function moveUnitToward(unit: Unit, target: Vec2, dt: number): boolean {
  const dx = target.x - unit.x;
  const dy = target.y - unit.y;
  const dist = Math.hypot(dx, dy);
  const speed = UNIT_STATS[unit.kind].speed;
  const step = speed * dt;
  if (dist <= step || dist < 1e-6) {
    unit.x = target.x;
    unit.y = target.y;
    return true;
  }
  const nx = dx / dist;
  const ny = dy / dist;
  unit.facing = Math.atan2(ny, nx);
  unit.x += nx * step;
  unit.y += ny * step;
  return false;
}

function followPath(
  state: SkirmishState,
  unit: Unit,
  order: { target: Vec2; path: Vec2[] },
  dt: number,
): boolean {
  // A tight bend can give two soldiers the same formation slot. Let the second
  // finish alongside the first instead of pushing forever against an occupied spot.
  if (order.path.length === 1 && distanceBetween(unit, order.target) <= unit.radius + 10 &&
      state.units.some(other => other !== unit && other.side === unit.side
        && distanceBetween(other, unit) <= other.radius + unit.radius + 2)) return true;
  while (order.path.length > 0 && distanceBetween(unit, order.path[0]) <= 10) {
    order.path.shift();
  }
  if (order.path.length === 0) {
    if (distanceBetween(unit, order.target) <= 14) return true;
    if (!hasClearLine(state.map, unit, order.target, 8)) {
      order.path = findPath(state.map, unit, order.target);
    } else {
      return moveUnitToward(unit, order.target, dt) || distanceBetween(unit, order.target) <= 14;
    }
  }
  if (order.path.length === 0) return true;
  if (!hasClearLine(state.map, unit, order.path[0], 8)) {
    order.path = findPath(state.map, unit, order.target);
    if (order.path.length === 0) return true;
  }
  const reached = moveUnitToward(unit, order.path[0], dt);
  if (reached) order.path.shift();
  return order.path.length === 0 && distanceBetween(unit, order.target) <= 14;
}

function acquireLocalTarget(state: SkirmishState, unit: Unit): CombatTarget | null {
  const aggro = UNIT_STATS[unit.kind].aggroRadius;
  if (aggro <= 0) return null;
  const enemySide = opponentOf(unit.side);

  let bestCombat: Unit | null = null;
  let bestCombatDist = Infinity;
  let bestVillager: Unit | null = null;
  let bestVillagerDist = Infinity;

  for (const enemy of state.units) {
    if (enemy.side !== enemySide || enemy.hp <= 0) continue;
    const dist = distanceBetween(unit, enemy);
    if (dist > aggro + enemy.radius) continue;
    if (enemy.kind !== "villager") {
      if (dist < bestCombatDist) {
        bestCombatDist = dist;
        bestCombat = enemy;
      }
    } else if (dist < bestVillagerDist) {
      bestVillagerDist = dist;
      bestVillager = enemy;
    }
  }

  if (bestCombat) return { kind: "unit", entity: bestCombat };
  if (bestVillager) return { kind: "unit", entity: bestVillager };

  let bestBuilding: Building | null = null;
  let bestBuildingDist = Infinity;
  for (const building of state.buildings) {
    if (building.side !== enemySide || building.status === "footprint" || building.hp <= 0) continue;
    const edgeDist = distanceBetween(unit, building) - building.radius;
    if (edgeDist > aggro) continue;
    if (edgeDist < bestBuildingDist) {
      bestBuildingDist = edgeDist;
      bestBuilding = building;
    }
  }

  return bestBuilding ? { kind: "building", entity: bestBuilding } : null;
}

function steerToward(state: SkirmishState, unit: Unit, target: Vec2, dt: number): void {
  if (hasClearLine(state.map, unit, target, 9)) {
    moveUnitToward(unit, target, dt);
  } else {
    const path = findPath(state.map, unit, target);
    if (path.length > 0) moveUnitToward(unit, path[0], dt);
  }
}

function applyDamage(state: SkirmishState, target: CombatTarget, damage: number, ranged: boolean): void {
  target.entity.hp = Math.max(0, target.entity.hp - damage);
  state.events.push({ type: "combatHit", ranged, x: target.entity.x, y: target.entity.y });
  if (target.kind === "unit") {
    target.entity.hitFlash = 0.14;
  } else if (target.entity.kind === "keep") {
    state.events.push({ type: "keepUnderAttack", side: target.entity.side, x: target.entity.x, y: target.entity.y });
    if (target.entity.side === "player") {
      state.effects.push({ kind: "alert", x: target.entity.x, y: target.entity.y, age: 0, duration: 0.5 });
    }
  }
}

function engageTarget(state: SkirmishState, unit: Unit, target: CombatTarget, dt: number): void {
  const stats = UNIT_STATS[unit.kind];
  const targetEntity = target.entity;
  const dist = distanceBetween(unit, targetEntity);
  const reach = stats.range + targetEntity.radius;
  unit.facing = Math.atan2(targetEntity.y - unit.y, targetEntity.x - unit.x);

  if (dist > reach) {
    steerToward(state, unit, targetEntity, dt);
    return;
  }

  if (unit.cooldown > 0) return;

  const defenderKind = target.kind === "unit" ? target.entity.kind : null;
  const damage = damageForMatchup(unit.kind, defenderKind, state.sides[unit.side].upgradeTier);
  unit.cooldown = stats.attackCooldown;

  if (stats.projectileSpeed > 0) {
    state.projectiles.push({
      id: state.nextEntityId++,
      side: unit.side,
      x: unit.x + Math.cos(unit.facing) * (unit.radius + 3),
      y: unit.y + Math.sin(unit.facing) * (unit.radius + 3),
      targetId: targetEntity.id,
      targetX: targetEntity.x,
      targetY: targetEntity.y,
      speed: stats.projectileSpeed,
      damage,
    });
  } else {
    applyDamage(state, target, damage, false);
    state.effects.push({
      kind: "slash",
      x: (unit.x + targetEntity.x) / 2,
      y: (unit.y + targetEntity.y) / 2,
      age: 0,
      duration: 0.2,
    });
  }
}

function stepGather(state: SkirmishState, unit: Unit, dt: number): void {
  const order = unit.order;
  if (order.type !== "gather") return;
  const dropOff = findNearestDropOff(state, unit.side, unit);
  if (!dropOff) {
    unit.order = { type: "idle" };
    return;
  }

  let node = state.nodes.find(n => n.id === order.nodeId);
  if (order.phase === "returning") {
    const dropDist = dropOff.radius + unit.radius + 10;
    if (distanceBetween(unit, dropOff) <= dropDist) {
      if (unit.carryKind && unit.carryAmount > 0) {
        state.sides[unit.side].resources[unit.carryKind] += Math.round(unit.carryAmount);
      }
      unit.carryAmount = 0;
      unit.carryKind = null;
      // A queued task follows this delivery instead of waiting for the whole node to run dry.
      if (unit.queuedOrders.length) {
        unit.order = { type: "idle" };
        return;
      }
      if (!node || node.amount <= 0) {
        const replacement = findNearestNode(state.nodes, dropOff, node?.kind)
          ?? findNearestNode(state.nodes, dropOff);
        if (!replacement) {
          unit.order = { type: "idle" };
          return;
        }
        unit.order = { type: "gather", nodeId: replacement.id, phase: "toNode" };
      } else {
        order.phase = "toNode";
      }
    } else {
      steerToward(state, unit, dropOff, dt);
    }
    return;
  }

  if (!node || node.amount <= 0) {
    if (unit.carryAmount > 0 && unit.carryKind) {
      order.phase = "returning";
      return;
    }
    if (unit.queuedOrders.length) {
      unit.order = { type: "idle" };
      return;
    }
    const replacement = findNearestNode(state.nodes, unit, node?.kind)
      ?? findNearestNode(state.nodes, unit);
    if (!replacement) {
      unit.order = { type: "idle" };
      return;
    }
    node = replacement;
    unit.order = { type: "gather", nodeId: node.id, phase: "toNode" };
  }

  const harvestDist = node.radius + unit.radius + 8;
  if (distanceBetween(unit, node) > harvestDist) {
    if (unit.order.type === "gather") unit.order.phase = "toNode";
    steerToward(state, unit, node, dt);
    return;
  }

  if (unit.order.type !== "gather") return;
  unit.order.phase = "harvesting";
  unit.facing = Math.atan2(node.y - unit.y, node.x - unit.x);
  if (unit.carryKind && unit.carryKind !== node.kind) {
    unit.carryAmount = 0;
  }
  unit.carryKind = node.kind;
  const taken = Math.min(
    VILLAGER_GATHER_RATE * dt,
    VILLAGER_CARRY_CAPACITY - unit.carryAmount,
    node.amount,
  );
  unit.carryAmount += taken;
  node.amount = Math.max(0, node.amount - taken);

  if (unit.carryAmount >= VILLAGER_CARRY_CAPACITY - 1e-6 || node.amount <= 0) {
    unit.carryAmount = Math.min(VILLAGER_CARRY_CAPACITY, Math.round(unit.carryAmount));
    unit.order.phase = "returning";
  }
}

function stepProjectiles(state: SkirmishState, dt: number): void {
  const remaining: SkirmishState["projectiles"] = [];
  for (const proj of state.projectiles) {
    const enemySide = opponentOf(proj.side);
    const target = findCombatTargetById(state, enemySide, proj.targetId);
    if (target) {
      proj.targetX = target.entity.x;
      proj.targetY = target.entity.y;
    }
    const dx = proj.targetX - proj.x;
    const dy = proj.targetY - proj.y;
    const dist = Math.hypot(dx, dy);
    const step = proj.speed * dt;
    if (dist <= step + 4) {
      if (target) applyDamage(state, target, proj.damage, true);
      continue;
    }
    proj.x += (dx / dist) * step;
    proj.y += (dy / dist) * step;
    remaining.push(proj);
  }
  state.projectiles = remaining;
}

function resolveCollisions(state: SkirmishState): void {
  const units = state.units;
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = a.radius + b.radius + 1;
      if (dist >= minDist) continue;
      let nx: number;
      let ny: number;
      if (dist < 1e-5) {
        const angle = (a.id * 2.39996 + b.id) % (Math.PI * 2);
        nx = Math.cos(angle);
        ny = Math.sin(angle);
      } else {
        nx = dx / dist;
        ny = dy / dist;
      }
      const push = (minDist - dist) * 0.45;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
    }
  }

  for (const unit of units) {
    for (const obstacle of state.map.obstacles) {
      const dx = unit.x - obstacle.x;
      const dy = unit.y - obstacle.y;
      const dist = Math.hypot(dx, dy);
      const minDist = obstacle.radius + unit.radius;
      if (dist < minDist) {
        const nx = dist > 1e-5 ? dx / dist : 1;
        const ny = dist > 1e-5 ? dy / dist : 0;
        unit.x = obstacle.x + nx * minDist;
        unit.y = obstacle.y + ny * minDist;
      }
    }
    const clamped = clampToWorld(unit, unit.radius + 4);
    unit.x = clamped.x;
    unit.y = clamped.y;
  }
}

export function stepUnits(state: SkirmishState, dt: number): void {
  for (const unit of state.units) {
    if (unit.cooldown > 0) unit.cooldown = Math.max(0, unit.cooldown - dt);
    if (unit.hitFlash > 0) unit.hitFlash = Math.max(0, unit.hitFlash - dt);

    switch (unit.order.type) {
      case "gather":
        stepGather(state, unit, dt);
        break;

      case "move":
        if (followPath(state, unit, unit.order, dt)) {
          unit.order = { type: "idle" };
        }
        break;

      case "attackMove": {
        const threat = acquireLocalTarget(state, unit);
        if (threat) {
          engageTarget(state, unit, threat, dt);
        } else if (followPath(state, unit, unit.order, dt)) {
          unit.order = { type: "idle" };
        }
        break;
      }

      case "attackTarget": {
        const target = findCombatTargetById(state, opponentOf(unit.side), unit.order.targetId);
        if (!target) {
          unit.order = { type: "idle" };
        } else {
          engageTarget(state, unit, target, dt);
        }
        break;
      }

      case "idle": {
        const threat = acquireLocalTarget(state, unit);
        if (threat) engageTarget(state, unit, threat, dt);
        break;
      }
    }

    // Skip vanished targets and depleted nodes without dropping the rest of the route.
    while (unit.order.type === "idle" && unit.queuedOrders.length) {
      startOrder(state, unit, unit.queuedOrders.shift()!);
    }
  }

  stepProjectiles(state, dt);
  resolveCollisions(state);
}
