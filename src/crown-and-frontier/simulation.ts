import { createAiState, stepAi } from "./ai";
import {
  clampToWorld,
  findPath,
  generateMap,
  hasClearLine,
  isPointPassable,
  mirrorPoint,
  resolvePassableTarget,
} from "./map";
import {
  BUILDING_STATS,
  type Building,
  canAfford,
  type Command,
  countControlledShrines,
  damageForMatchup,
  distanceBetween,
  findBuilding,
  FIXED_DT,
  isSignatureBuilding,
  MAX_QUEUE_LENGTH,
  opponentOf,
  type ResourceCost,
  type ResourceKind,
  type ResourceNode,
  SHRINE_CAPTURE_TIME,
  SHRINE_DECAY_FACTOR,
  SHRINE_VICTORY_REQUIRED,
  SHRINE_VICTORY_SECONDS,
  type Side,
  type SkirmishState,
  STARTING_RESOURCES,
  STARTING_VANGUARD_OFFSETS,
  STARTING_VILLAGER_OFFSETS,
  TECH_HP_MULTIPLIER,
  TECH_UPGRADE_COST,
  TECH_UPGRADE_TIME,
  type Unit,
  type UnitKind,
  UNIT_STATS,
  type Vec2,
  VILLAGER_CARRY_CAPACITY,
  VILLAGER_GATHER_RATE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";

export interface SkirmishOptions {
  aiEnabled?: boolean;
}

type CombatTarget =
  | { kind: "unit"; entity: Unit }
  | { kind: "building"; entity: Building };

function findNearestNode(
  nodes: readonly ResourceNode[],
  from: Vec2,
  kind?: ResourceKind,
): ResourceNode | undefined {
  let best: ResourceNode | undefined;
  let bestDist = Infinity;
  for (const node of nodes) {
    if (node.amount <= 0) continue;
    if (kind && node.kind !== kind) continue;
    const dist = distanceBetween(node, from);
    if (dist < bestDist) {
      bestDist = dist;
      best = node;
    }
  }
  return best;
}

function getKeep(state: SkirmishState, side: Side): Building | undefined {
  return findBuilding(state.buildings, side, "keep", "built");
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

function createUnit(
  id: number,
  side: Side,
  kind: UnitKind,
  pos: Vec2,
  facing: number,
  upgradeTier = 0,
): Unit {
  const stats = UNIT_STATS[kind];
  const maxHp = kind !== "villager" && upgradeTier > 0
    ? Math.round(stats.maxHp * TECH_HP_MULTIPLIER)
    : stats.maxHp;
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
    hitFlash: 0,
  };
}

export function createSkirmish(seed: string, options: SkirmishOptions = {}): SkirmishState {
  const generated = generateMap(seed);
  let nextId = generated.nextEntityId;
  const allocId = () => nextId++;

  const playerKeep = findBuilding(generated.buildings, "player", "keep")!;
  const rivalKeep = findBuilding(generated.buildings, "rival", "keep")!;
  const units: Unit[] = [];

  const spawnStartingSide = (side: Side, keep: Building) => {
    const foodNode = findNearestNode(generated.nodes, keep, "food");
    const goldNode = findNearestNode(generated.nodes, keep, "gold");
    const facing = Math.atan2(WORLD_HEIGHT / 2 - keep.y, WORLD_WIDTH / 2 - keep.x);

    for (const { offset, resource } of STARTING_VILLAGER_OFFSETS) {
      const playerPos = clampToWorld({ x: playerKeep.x + offset.x, y: playerKeep.y + offset.y });
      const pos = side === "player" ? playerPos : mirrorPoint(playerPos);
      const villager = createUnit(allocId(), side, "villager", pos, facing);
      const node = resource === "food" ? foodNode : goldNode;
      if (node) {
        villager.order = { type: "gather", nodeId: node.id, phase: "toNode" };
      }
      units.push(villager);
    }

    // Starting frontier vanguard stationed cleanly ahead of the Barracks and Range-Stable footprints.
    for (const { kind, offset } of STARTING_VANGUARD_OFFSETS) {
      const playerPos = clampToWorld({ x: playerKeep.x + offset.x, y: playerKeep.y + offset.y });
      const pos = side === "player" ? playerPos : mirrorPoint(playerPos);
      units.push(createUnit(allocId(), side, kind, pos, facing));
    }
  };

  spawnStartingSide("player", playerKeep);
  spawnStartingSide("rival", rivalKeep);

  return {
    seed,
    tick: 0,
    elapsed: 0,
    result: null,
    victoryReason: null,
    nextEntityId: nextId,
    map: generated.map,
    sides: {
      player: {
        resources: { ...STARTING_RESOURCES },
        unitsTrained: 0,
        shrineHoldSeconds: 0,
        upgradeTier: 0,
        upgrading: false,
        upgradeProgress: 0,
      },
      rival: {
        resources: { ...STARTING_RESOURCES },
        unitsTrained: 0,
        shrineHoldSeconds: 0,
        upgradeTier: 0,
        upgrading: false,
        upgradeProgress: 0,
      },
    },
    buildings: generated.buildings,
    nodes: generated.nodes,
    shrines: generated.shrines,
    ai: createAiState(seed, options.aiEnabled ?? true),
    units,
    projectiles: [],
    effects: [],
    events: [],
  };
}

function spendResources(resources: ResourceCost, cost: ResourceCost): void {
  resources.food -= cost.food;
  resources.gold -= cost.gold;
}

function chooseVillagerRallyNode(state: SkirmishState, keep: Building): ResourceNode | undefined {
  if (keep.rallyNodeId !== null) {
    const manual = state.nodes.find(n => n.id === keep.rallyNodeId && n.amount > 0);
    if (manual) return manual;
  }
  const villagers = state.units.filter(u => u.side === keep.side && u.kind === "villager");
  let onFood = 0;
  let onGold = 0;
  for (const villager of villagers) {
    const order = villager.order;
    if (order.type !== "gather") continue;
    const node = state.nodes.find(n => n.id === order.nodeId);
    if (node?.kind === "gold") onGold++;
    else if (node?.kind === "food") onFood++;
  }
  const preferred: ResourceKind = onGold * 2 < onFood ? "gold" : "food";
  return findNearestNode(state.nodes, keep, preferred) ?? findNearestNode(state.nodes, keep);
}

function spawnProducedUnit(state: SkirmishState, building: Building, kind: UnitKind): void {
  const angle = Math.atan2(building.rallyPoint.y - building.y, building.rallyPoint.x - building.x);
  const spawnDist = building.radius + UNIT_STATS[kind].radius + 6;
  const spawnPos = clampToWorld({
    x: building.x + Math.cos(angle) * spawnDist,
    y: building.y + Math.sin(angle) * spawnDist,
  });
  const unit = createUnit(
    state.nextEntityId++,
    building.side,
    kind,
    spawnPos,
    angle,
    state.sides[building.side].upgradeTier,
  );
  if (kind === "villager") {
    const rallyNode = chooseVillagerRallyNode(state, building);
    if (rallyNode) {
      unit.order = { type: "gather", nodeId: rallyNode.id, phase: "toNode" };
    }
  } else {
    const path = findPath(state.map, spawnPos, building.rallyPoint);
    unit.order = { type: "move", target: building.rallyPoint, path };
  }
  state.units.push(unit);
  state.sides[building.side].unitsTrained += 1;
}

function stepBuildings(state: SkirmishState, dt: number): void {
  for (const building of state.buildings) {
    if (building.status === "building") {
      const stats = BUILDING_STATS[building.kind];
      const prevProgress = building.buildProgress;
      const nextProgress = Math.min(1, prevProgress + dt / stats.buildTime);
      const hpDelta = (stats.maxHp - 1) * (nextProgress - prevProgress);
      building.buildProgress = nextProgress;
      building.hp = Math.min(stats.maxHp, building.hp + hpDelta);
      if (nextProgress >= 1 - 1e-6) {
        building.status = "built";
        building.buildProgress = 1;
        building.hp = Math.min(stats.maxHp, Math.max(1, Math.round(building.hp)));
        state.events.push({ type: "buildingBuilt", side: building.side, kind: building.kind, x: building.x, y: building.y });
      }
      continue;
    }

    if (building.status !== "built" || building.queue.length === 0) continue;
    const active = building.queue[0];
    active.remaining -= dt;
    if (active.remaining <= 1e-6) {
      building.queue.shift();
      spawnProducedUnit(state, building, active.kind);
    }
  }

  for (const side of ["player", "rival"] as const) {
    const sideState = state.sides[side];
    if (!sideState.upgrading) continue;
    const forge = findBuilding(state.buildings, side, "forge", "built");
    if (!forge) {
      sideState.upgrading = false;
      sideState.upgradeProgress = 0;
      continue;
    }
    sideState.upgradeProgress = Math.min(1, sideState.upgradeProgress + dt / TECH_UPGRADE_TIME);
    if (sideState.upgradeProgress >= 1 - 1e-6) {
      sideState.upgrading = false;
      sideState.upgradeProgress = 1;
      sideState.upgradeTier = 1;
      for (const unit of state.units) {
        if (unit.side !== side || unit.kind === "villager") continue;
        const boostedMax = Math.round(UNIT_STATS[unit.kind].maxHp * TECH_HP_MULTIPLIER);
        const delta = Math.max(0, boostedMax - unit.maxHp);
        unit.maxHp = boostedMax;
        unit.hp += delta;
      }
      state.events.push({ type: "techResearched", side, tier: sideState.upgradeTier });
      state.effects.push({ kind: "shrineCapture", x: forge.x, y: forge.y, age: 0, duration: 0.65 });
    }
  }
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

function findCombatTargetById(state: SkirmishState, enemySide: Side, targetId: number): CombatTarget | null {
  const unit = state.units.find(u => u.id === targetId && u.side === enemySide && u.hp > 0);
  if (unit) return { kind: "unit", entity: unit };
  const building = state.buildings.find(
    b => b.id === targetId && b.side === enemySide && b.status !== "footprint" && b.hp > 0,
  );
  if (building) return { kind: "building", entity: building };
  return null;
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

function stepGather(state: SkirmishState, unit: Unit, dt: number) {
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

function formationTargets(state: SkirmishState, count: number, center: Vec2): Vec2[] {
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

function stepShrines(state: SkirmishState, dt: number): void {
  const captureStep = dt / SHRINE_CAPTURE_TIME;
  const decayStep = captureStep * SHRINE_DECAY_FACTOR;

  for (const shrine of state.shrines) {
    let playerCount = 0;
    let rivalCount = 0;
    for (const unit of state.units) {
      if (unit.hp <= 0) continue;
      if (distanceBetween(unit, shrine) <= shrine.radius) {
        if (unit.side === "player") playerCount++;
        else rivalCount++;
      }
    }

    const wasContested = shrine.contested;
    if (playerCount > 0 && rivalCount > 0) {
      shrine.contested = true;
      shrine.capturingSide = null;
      if (!wasContested) {
        state.events.push({ type: "shrineContested", shrineId: shrine.id, label: shrine.label });
        state.effects.push({ kind: "alert", x: shrine.x, y: shrine.y, age: 0, duration: 0.6 });
      }
      continue;
    }

    shrine.contested = false;
    if (playerCount > 0) {
      shrine.captureProgress = Math.min(1, shrine.captureProgress + captureStep);
      if (shrine.owner === "rival" && shrine.captureProgress >= -1e-6) {
        shrine.owner = null;
        if (shrine.captureProgress < 0) shrine.captureProgress = 0;
        state.events.push({ type: "shrineNeutralized", shrineId: shrine.id, label: shrine.label, previousOwner: "rival" });
      }
      if (shrine.captureProgress >= 1 - 1e-6) {
        shrine.captureProgress = 1;
        shrine.capturingSide = null;
        if (shrine.owner !== "player") {
          shrine.owner = "player";
          state.events.push({ type: "shrineCaptured", shrineId: shrine.id, label: shrine.label, side: "player" });
          state.effects.push({ kind: "shrineCapture", x: shrine.x, y: shrine.y, age: 0, duration: 0.65 });
        }
      } else {
        shrine.capturingSide = "player";
      }
      continue;
    }

    if (rivalCount > 0) {
      shrine.captureProgress = Math.max(-1, shrine.captureProgress - captureStep);
      if (shrine.owner === "player" && shrine.captureProgress <= 1e-6) {
        shrine.owner = null;
        if (shrine.captureProgress > 0) shrine.captureProgress = 0;
        state.events.push({ type: "shrineNeutralized", shrineId: shrine.id, label: shrine.label, previousOwner: "player" });
      }
      if (shrine.captureProgress <= -1 + 1e-6) {
        shrine.captureProgress = -1;
        shrine.capturingSide = null;
        if (shrine.owner !== "rival") {
          shrine.owner = "rival";
          state.events.push({ type: "shrineCaptured", shrineId: shrine.id, label: shrine.label, side: "rival" });
          state.effects.push({ kind: "shrineCapture", x: shrine.x, y: shrine.y, age: 0, duration: 0.65 });
        }
      } else {
        shrine.capturingSide = "rival";
      }
      continue;
    }

    shrine.capturingSide = null;
    if (shrine.owner === null) {
      if (Math.abs(shrine.captureProgress) <= decayStep) {
        shrine.captureProgress = 0;
      } else {
        shrine.captureProgress -= Math.sign(shrine.captureProgress) * decayStep;
      }
    } else if (shrine.owner === "player" && shrine.captureProgress < 1) {
      shrine.captureProgress = Math.min(1, shrine.captureProgress + decayStep);
    } else if (shrine.owner === "rival" && shrine.captureProgress > -1) {
      shrine.captureProgress = Math.max(-1, shrine.captureProgress - decayStep);
    }
  }

  for (const side of ["player", "rival"] as const) {
    if (countControlledShrines(state.shrines, side) < SHRINE_VICTORY_REQUIRED) continue;
    const prev = state.sides[side].shrineHoldSeconds;
    const next = Math.min(SHRINE_VICTORY_SECONDS, prev + dt);
    state.sides[side].shrineHoldSeconds = next;
    for (const remaining of [30, 10]) {
      const threshold = SHRINE_VICTORY_SECONDS - remaining;
      if (prev < threshold && next >= threshold) {
        state.events.push({ type: "shrineCountdownMilestone", side, remainingSeconds: remaining });
      }
    }
  }
}

function cleanupAndCheckOutcome(state: SkirmishState): void {
  const surviving: Unit[] = [];
  for (const unit of state.units) {
    if (unit.hp > 0) {
      surviving.push(unit);
    } else {
      state.events.push({ type: "unitSlain", side: unit.side, kind: unit.kind, x: unit.x, y: unit.y });
    }
  }
  state.units = surviving;
  const survivingBuildings: Building[] = [];
  for (const building of state.buildings) {
    if (building.status === "footprint" || building.hp > 0) {
      survivingBuildings.push(building);
      continue;
    }
    if (building.kind === "keep") {
      building.hp = 0;
      survivingBuildings.push(building);
      continue;
    }
    // Refund queued units when any production building is razed.
    const resources = state.sides[building.side].resources;
    for (const item of building.queue) {
      const cost = UNIT_STATS[item.kind].cost;
      resources.food += cost.food;
      resources.gold += cost.gold;
    }
    if (isSignatureBuilding(building.kind)) {
      if (building.kind === "forge" && state.sides[building.side].upgrading) {
        state.sides[building.side].upgrading = false;
        state.sides[building.side].upgradeProgress = 0;
      }
      continue;
    }
    // Home Barracks / Range-Stable raze back to rebuildable footprints.
    building.status = "footprint";
    building.buildProgress = 0;
    building.hp = 0;
    building.queue = [];
    survivingBuildings.push(building);
  }
  state.buildings = survivingBuildings;

  const playerKeep = findBuilding(state.buildings, "player", "keep");
  const rivalKeep = findBuilding(state.buildings, "rival", "keep");
  const playerKeepDown = playerKeep !== undefined && playerKeep.hp <= 0;
  const rivalKeepDown = rivalKeep !== undefined && rivalKeep.hp <= 0;
  if (playerKeepDown && rivalKeepDown) {
    state.result = "draw";
    state.victoryReason = "mutualKeepRaze";
  } else if (playerKeepDown) {
    state.result = "defeat";
    state.victoryReason = "keepRaze";
  } else if (rivalKeepDown) {
    state.result = "victory";
    state.victoryReason = "keepRaze";
  } else if (state.sides.player.shrineHoldSeconds >= SHRINE_VICTORY_SECONDS - 1e-6) {
    state.sides.player.shrineHoldSeconds = SHRINE_VICTORY_SECONDS;
    state.result = "victory";
    state.victoryReason = "sacredShrines";
  } else if (state.sides.rival.shrineHoldSeconds >= SHRINE_VICTORY_SECONDS - 1e-6) {
    state.sides.rival.shrineHoldSeconds = SHRINE_VICTORY_SECONDS;
    state.result = "defeat";
    state.victoryReason = "sacredShrines";
  }

  if (state.result && state.victoryReason) {
    state.events.push({ type: "runEnded", result: state.result, reason: state.victoryReason });
  }
}

function findClearBuildingSite(state: SkirmishState, desired: Vec2, radius: number): Vec2 | null {
  const isClear = (candidate: Vec2): boolean => {
    const margin = radius + 16;
    if (candidate.x < margin || candidate.x > WORLD_WIDTH - margin
      || candidate.y < margin || candidate.y > WORLD_HEIGHT - margin) {
      return false;
    }
    if (!isPointPassable(state.map, candidate, radius + 4)) return false;
    for (const building of state.buildings) {
      if (distanceBetween(candidate, building) < building.radius + radius + 14) return false;
    }
    for (const node of state.nodes) {
      if (node.amount > 0 && distanceBetween(candidate, node) < node.radius + radius + 12) return false;
    }
    for (const shrine of state.shrines) {
      if (distanceBetween(candidate, shrine) < shrine.radius + radius + 10) return false;
    }
    return true;
  };

  const rounded = { x: Math.round(desired.x), y: Math.round(desired.y) };
  if (isClear(rounded)) return rounded;

  const rings = [24, 48, 72, 96, 128];
  for (const dist of rings) {
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const candidate = {
        x: Math.round(desired.x + Math.cos(angle) * dist),
        y: Math.round(desired.y + Math.sin(angle) * dist),
      };
      if (isClear(candidate)) return candidate;
    }
  }
  return null;
}

function findTrainerForUnit(state: SkirmishState, side: Side, kind: UnitKind): Building | undefined {
  const stats = UNIT_STATS[kind];
  const candidates = state.buildings.filter(building => {
    if (building.side !== side || building.status !== "built") return false;
    if (building.queue.length >= MAX_QUEUE_LENGTH) return false;
    if (kind === "spearman") {
      return building.kind === "barracks" || building.kind === "forwardBarracks";
    }
    return building.kind === stats.trainedAt;
  });
  if (candidates.length === 0) return undefined;
  candidates.sort((a, b) => {
    if (a.queue.length !== b.queue.length) return a.queue.length - b.queue.length;
    if (a.kind === "forwardBarracks" && b.kind !== "forwardBarracks") return -1;
    if (b.kind === "forwardBarracks" && a.kind !== "forwardBarracks") return 1;
    return a.id - b.id;
  });
  return candidates[0];
}

export function applyCommand(state: SkirmishState, command: Command): boolean {
  if (state.result) return false;

  switch (command.type) {
    case "build": {
      const building = findBuilding(state.buildings, command.side, command.kind);
      if (!building || building.status !== "footprint") return false;
      const stats = BUILDING_STATS[command.kind];
      const resources = state.sides[command.side].resources;
      if (!canAfford(resources, stats.cost)) return false;
      spendResources(resources, stats.cost);
      building.status = "building";
      building.buildProgress = 0;
      building.hp = 1;
      return true;
    }

    case "buildStructure": {
      if (findBuilding(state.buildings, command.side, command.kind)) return false;
      const stats = BUILDING_STATS[command.kind];
      const resources = state.sides[command.side].resources;
      if (!canAfford(resources, stats.cost)) return false;
      const site = findClearBuildingSite(state, command.target, stats.radius);
      if (!site) return false;
      spendResources(resources, stats.cost);
      const towardCenter = Math.atan2(WORLD_HEIGHT / 2 - site.y, WORLD_WIDTH / 2 - site.x);
      state.buildings.push({
        id: state.nextEntityId++,
        side: command.side,
        kind: command.kind,
        x: site.x,
        y: site.y,
        radius: stats.radius,
        status: "building",
        buildProgress: 0,
        hp: 1,
        maxHp: stats.maxHp,
        queue: [],
        rallyPoint: clampToWorld({
          x: site.x + Math.cos(towardCenter) * (stats.radius + 46),
          y: site.y + Math.sin(towardCenter) * (stats.radius + 46),
        }),
        rallyNodeId: null,
      });
      return true;
    }

    case "researchTech": {
      const sideState = state.sides[command.side];
      if (sideState.upgradeTier > 0 || sideState.upgrading) return false;
      if (!findBuilding(state.buildings, command.side, "forge", "built")) return false;
      if (!canAfford(sideState.resources, TECH_UPGRADE_COST)) return false;
      spendResources(sideState.resources, TECH_UPGRADE_COST);
      sideState.upgrading = true;
      sideState.upgradeProgress = 0;
      return true;
    }

    case "queue": {
      const stats = UNIT_STATS[command.kind];
      const building = findTrainerForUnit(state, command.side, command.kind);
      if (!building) return false;
      const resources = state.sides[command.side].resources;
      if (!canAfford(resources, stats.cost)) return false;
      spendResources(resources, stats.cost);
      building.queue.push({ kind: command.kind, remaining: stats.trainTime, total: stats.trainTime });
      return true;
    }

    case "setRallyNode": {
      const keep = getKeep(state, command.side);
      const node = state.nodes.find(n => n.id === command.nodeId && n.amount > 0);
      if (!keep || !node) return false;
      keep.rallyNodeId = node.id;
      state.effects.push({ kind: "gather", x: node.x, y: node.y, age: 0, duration: 0.45 });
      return true;
    }

    case "gather": {
      const node = state.nodes.find(n => n.id === command.nodeId && n.amount > 0);
      if (!node) return false;
      let assigned = false;
      const ids = new Set(command.unitIds);
      for (const unit of state.units) {
        if (unit.side !== command.side || unit.kind !== "villager" || !ids.has(unit.id)) continue;
        if (unit.carryKind && unit.carryKind !== node.kind) {
          unit.carryAmount = 0;
          unit.carryKind = null;
        }
        unit.order = { type: "gather", nodeId: node.id, phase: "toNode" };
        assigned = true;
      }
      if (assigned) {
        state.effects.push({ kind: "gather", x: node.x, y: node.y, age: 0, duration: 0.45 });
      }
      return assigned;
    }

    case "move":
    case "attackMove": {
      const ids = new Set(command.unitIds);
      const selected = state.units.filter(u => u.side === command.side && ids.has(u.id));
      if (selected.length === 0) return false;
      const destinations = formationTargets(state, selected.length, command.target);
      for (let i = 0; i < selected.length; i++) {
        const unit = selected[i];
        const dest = destinations[i];
        const path = findPath(state.map, unit, dest);
        const resolved = path.length > 0 ? path[path.length - 1] : dest;
        unit.order = command.type === "move"
          ? { type: "move", target: resolved, path }
          : { type: "attackMove", target: resolved, path };
      }
      const marker = clampToWorld(command.target);
      state.effects.push({ kind: command.type, x: marker.x, y: marker.y, age: 0, duration: 0.45 });
      return true;
    }

    case "attackTarget": {
      const enemySide = opponentOf(command.side);
      const target = findCombatTargetById(state, enemySide, command.targetId);
      if (!target) return false;
      const ids = new Set(command.unitIds);
      let assigned = false;
      for (const unit of state.units) {
        if (unit.side !== command.side || !ids.has(unit.id)) continue;
        unit.order = { type: "attackTarget", targetId: target.entity.id };
        assigned = true;
      }
      if (assigned) {
        state.effects.push({
          kind: "attackTarget",
          x: target.entity.x,
          y: target.entity.y,
          age: 0,
          duration: 0.45,
        });
      }
      return assigned;
    }
  }
}

export function stepSkirmish(state: SkirmishState, dt = FIXED_DT): void {
  state.events = [];
  if (state.result || !(dt > 0)) return;
  const ticks = Math.max(1, Math.round(dt / FIXED_DT));
  for (let i = 0; i < ticks; i++) {
    stepFixedTick(state);
    if (state.result) break;
  }
}

function stepFixedTick(state: SkirmishState): void {
  if (state.result) return;
  const dt = FIXED_DT;
  state.tick += 1;
  state.elapsed = state.tick * FIXED_DT;

  stepAi(state, command => applyCommand(state, command));
  stepBuildings(state, dt);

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
  }

  stepProjectiles(state, dt);
  resolveCollisions(state);
  stepShrines(state, dt);
  cleanupAndCheckOutcome(state);

  const liveEffects: SkirmishState["effects"] = [];
  for (const effect of state.effects) {
    effect.age += dt;
    if (effect.age < effect.duration) liveEffects.push(effect);
  }
  state.effects = liveEffects;
}
