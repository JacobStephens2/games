import { isRemix } from "../kit/remix";
import { createAiState, stepAi } from "./ai";
import {
  clampToWorld,
  createBuilding,
  findPath,
  generateMap,
  isPointPassable,
  mirrorPoint,
} from "./map";
import {
  BUILDING_STATS,
  type Building,
  canAfford,
  canBuildingTrain,
  type Command,
  distanceBetween,
  findBuilding,
  findNearestNode,
  FIXED_DT,
  isSignatureBuilding,
  MAX_QUEUE_LENGTH,
  maxHpForUnit,
  opponentOf,
  type ResourceCost,
  type ResourceKind,
  type ResourceNode,
  SHRINE_VICTORY_SECONDS,
  type Side,
  type SideState,
  type SkirmishState,
  STARTING_RESOURCES,
  STARTING_VANGUARD_OFFSETS,
  STARTING_VILLAGER_OFFSETS,
  TECH_UPGRADE_COST,
  TECH_UPGRADE_TIME,
  type Unit,
  type UnitKind,
  UNIT_STATS,
  type Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";
import { stepShrines } from "./shrines";
import { createUnit, findCombatTargetById, formationTargets, stepUnits } from "./units";

export interface SkirmishOptions {
  aiEnabled?: boolean;
}

function getKeep(state: SkirmishState, side: Side): Building | undefined {
  return findBuilding(state.buildings, side, "keep", "built");
}

function createSideState(): SideState {
  return {
    resources: { ...STARTING_RESOURCES },
    unitsTrained: 0,
    shrineHoldSeconds: 0,
    upgradeTier: 0,
    upgrading: false,
    upgradeProgress: 0,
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
      player: createSideState(),
      rival: createSideState(),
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
    const shrines = isRemix(state.seed) ? state.shrines.filter(shrine => shrine.owner === building.side).length : 0;
    active.remaining -= dt * (1 + shrines * 0.5);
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
        const boostedMax = maxHpForUnit(unit.kind, sideState.upgradeTier);
        const delta = Math.max(0, boostedMax - unit.maxHp);
        unit.maxHp = boostedMax;
        unit.hp += delta;
      }
      state.events.push({ type: "techResearched", side, tier: sideState.upgradeTier });
      state.effects.push({ kind: "techUpgrade", x: forge.x, y: forge.y, age: 0, duration: 0.75 });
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
  const candidates = state.buildings.filter(
    building => building.side === side
      && building.status === "built"
      && building.queue.length < MAX_QUEUE_LENGTH
      && canBuildingTrain(building, kind),
  );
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
    case "surrender": {
      // A Surrender concedes the Run on the spot: the yielding side loses, whatever the board says.
      state.result = command.side === "player" ? "defeat" : "victory";
      state.victoryReason = "surrender";
      state.events.push({ type: "runEnded", result: state.result, reason: "surrender" });
      return true;
    }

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
      state.buildings.push(createBuilding(state.nextEntityId++, command.side, command.kind, site, "building"));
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
      if (command.side === "player") {
        state.effects.push({ kind: "gather", x: node.x, y: node.y, age: 0, duration: 0.45 });
      }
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
      if (assigned && command.side === "player") {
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
      if (command.side === "player") {
        const marker = clampToWorld(command.target);
        state.effects.push({ kind: command.type, x: marker.x, y: marker.y, age: 0, duration: 0.45 });
      }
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
      if (assigned && command.side === "player") {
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
  stepUnits(state, dt);
  stepShrines(state, dt);
  cleanupAndCheckOutcome(state);

  const liveEffects: SkirmishState["effects"] = [];
  for (const effect of state.effects) {
    effect.age += dt;
    if (effect.age < effect.duration) liveEffects.push(effect);
  }
  state.effects = liveEffects;
}
