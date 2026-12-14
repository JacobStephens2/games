import { createRandom } from "../kit/seed";
import {
  AI_TENDENCIES,
  type AiState,
  type AiTendency,
  type BuildableKind,
  BUILDING_STATS,
  type Building,
  canAfford,
  type CombatUnitKind,
  type Command,
  countControlledShrines,
  distanceBetween,
  findBuilding,
  type ResourceKind,
  type ResourceNode,
  type SacredShrine,
  type ShrineLabel,
  type SignatureBuildingKind,
  type SkirmishState,
  TECH_UPGRADE_COST,
  type Unit,
  UNIT_STATS,
  type Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";

export interface AiProfile {
  tendency: AiTendency;
  label: string;
  signatureBuilding: SignatureBuildingKind;
  signatureLabel: string;
  tellSummary: string;
  targetVillagers: number;
  goldVillagerRatio: number;
  primaryBuilding: BuildableKind;
  secondaryBuilding: BuildableKind;
  primaryUnit: CombatUnitKind;
  secondaryUnit: CombatUnitKind;
  firstWaveSize: number;
  pushThreshold: number;
  shrineOrder: readonly ShrineLabel[];
}

export const AI_PROFILES: Readonly<Record<AiTendency, AiProfile>> = {
  rush: {
    tendency: "rush",
    label: "Rush",
    signatureBuilding: "forwardBarracks",
    signatureLabel: "Forward Barracks",
    tellSummary: "Forward Barracks & Spearman wave",
    targetVillagers: 3,
    goldVillagerRatio: 0.34,
    primaryBuilding: "barracks",
    secondaryBuilding: "rangeStable",
    primaryUnit: "spearman",
    secondaryUnit: "rider",
    firstWaveSize: 5,
    pushThreshold: 7,
    shrineOrder: ["Center", "South", "North"],
  },
  boom: {
    tendency: "boom",
    label: "Boom",
    signatureBuilding: "econDepot",
    signatureLabel: "Field Mill",
    tellSummary: "Field Mill & Villager expansion",
    targetVillagers: 7,
    goldVillagerRatio: 0.43,
    primaryBuilding: "rangeStable",
    secondaryBuilding: "barracks",
    primaryUnit: "rider",
    secondaryUnit: "archer",
    firstWaveSize: 7,
    pushThreshold: 9,
    shrineOrder: ["North", "South", "Center"],
  },
  tech: {
    tendency: "tech",
    label: "Tech",
    signatureBuilding: "forge",
    signatureLabel: "War Forge",
    tellSummary: "War Forge & upgraded Archers",
    targetVillagers: 5,
    goldVillagerRatio: 0.55,
    primaryBuilding: "rangeStable",
    secondaryBuilding: "barracks",
    primaryUnit: "archer",
    secondaryUnit: "spearman",
    firstWaveSize: 6,
    pushThreshold: 8,
    shrineOrder: ["Center", "North", "South"],
  },
};

const MACRO_INTERVAL_TICKS = 30;
const TACTIC_INTERVAL_TICKS = 60;
const HOME_DEFENSE_RADIUS = 255;

const COUNTER_TO_PLAYER: Readonly<Record<CombatUnitKind, CombatUnitKind>> = {
  spearman: "archer",
  archer: "rider",
  rider: "spearman",
};

export function chooseAiTendency(seed: string): AiTendency {
  return createRandom(`${seed}:ai`).pick(AI_TENDENCIES);
}

export function createAiState(seed: string, enabled = true): AiState {
  return {
    enabled,
    tendency: chooseAiTendency(seed),
    nextMacroTick: MACRO_INTERVAL_TICKS,
    nextTacticTick: TACTIC_INTERVAL_TICKS,
    scouted: false,
  };
}

function findNearestAvailableNode(
  nodes: readonly ResourceNode[],
  from: Vec2,
  kind: ResourceKind,
  skipId?: number,
): ResourceNode | undefined {
  let best: ResourceNode | undefined;
  let bestDist = Infinity;
  for (const node of nodes) {
    if (node.amount <= 0 || node.kind !== kind || node.id === skipId) continue;
    const dist = distanceBetween(node, from);
    if (dist < bestDist) {
      bestDist = dist;
      best = node;
    }
  }
  return best;
}

function desiredSignatureTarget(state: SkirmishState, keep: Building, kind: SignatureBuildingKind): Vec2 {
  const centerShrine = state.shrines.find(s => s.label === "Center")
    ?? { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 };

  if (kind === "forwardBarracks") {
    return {
      x: Math.round(keep.x + (centerShrine.x - keep.x) * 0.52),
      y: Math.round(keep.y + (centerShrine.y - keep.y) * 0.42),
    };
  }

  if (kind === "econDepot") {
    const homeFood = findNearestAvailableNode(state.nodes, keep, "food");
    const expansionFood = findNearestAvailableNode(state.nodes, keep, "food", homeFood?.id);
    if (expansionFood) {
      const dx = keep.x - expansionFood.x;
      const dy = keep.y - expansionFood.y;
      const dist = Math.hypot(dx, dy) || 1;
      return {
        x: Math.round(expansionFood.x + (dx / dist) * 56),
        y: Math.round(expansionFood.y + (dy / dist) * 56),
      };
    }
    return { x: keep.x - 160, y: keep.y - 40 };
  }

  // War Forge placed visibly ahead of the rival Keep toward the frontier.
  return {
    x: Math.round(keep.x - 168),
    y: Math.round(keep.y + 88),
  };
}

function manageVillagers(
  state: SkirmishState,
  keep: Building,
  profile: AiProfile,
  dispatch: (command: Command) => boolean,
): void {
  const villagers = state.units.filter(u => u.side === "rival" && u.kind === "villager");
  if (villagers.length === 0) return;

  const homeFood = findNearestAvailableNode(state.nodes, keep, "food");
  const homeGold = findNearestAvailableNode(state.nodes, keep, "gold");
  const econDepot = findBuilding(state.buildings, "rival", "econDepot", "built");
  const expansionFood = econDepot
    ? findNearestAvailableNode(state.nodes, econDepot, "food")
    : undefined;

  const nodeKindById = new Map(state.nodes.map(n => [n.id, n.kind]));
  const foodWorkers: Unit[] = [];
  const goldWorkers: Unit[] = [];
  const idleWorkers: Unit[] = [];

  for (const villager of villagers) {
    if (villager.order.type === "gather") {
      const kind = nodeKindById.get(villager.order.nodeId);
      if (kind === "gold") goldWorkers.push(villager);
      else if (kind === "food") foodWorkers.push(villager);
      else idleWorkers.push(villager);
    } else {
      idleWorkers.push(villager);
    }
  }

  const desiredGold = Math.max(1, Math.min(villagers.length - 1, Math.round(villagers.length * profile.goldVillagerRatio)));
  const foodTarget = expansionFood && foodWorkers.length >= 2 ? expansionFood : homeFood;

  if (idleWorkers.length > 0) {
    const targetNode = goldWorkers.length < desiredGold ? (homeGold ?? foodTarget) : (foodTarget ?? homeGold);
    if (targetNode) {
      dispatch({ type: "gather", side: "rival", unitIds: idleWorkers.map(u => u.id), nodeId: targetNode.id });
    }
  } else if (goldWorkers.length < desiredGold && foodWorkers.length > 1 && homeGold) {
    dispatch({ type: "gather", side: "rival", unitIds: [foodWorkers[foodWorkers.length - 1].id], nodeId: homeGold.id });
  } else if (goldWorkers.length > desiredGold && foodTarget) {
    dispatch({ type: "gather", side: "rival", unitIds: [goldWorkers[goldWorkers.length - 1].id], nodeId: foodTarget.id });
  } else if (econDepot && expansionFood && homeFood && expansionFood.id !== homeFood.id) {
    const onExpansion = foodWorkers.filter(
      u => u.order.type === "gather" && u.order.nodeId === expansionFood.id,
    );
    if (onExpansion.length < 2 && foodWorkers.length >= 3) {
      const candidate = foodWorkers.find(u => u.order.type === "gather" && u.order.nodeId !== expansionFood.id);
      if (candidate) {
        dispatch({ type: "gather", side: "rival", unitIds: [candidate.id], nodeId: expansionFood.id });
      }
    }
  }

  const rallyTarget = goldWorkers.length < desiredGold ? homeGold : foodTarget;
  if (rallyTarget && keep.rallyNodeId !== rallyTarget.id) {
    dispatch({ type: "setRallyNode", side: "rival", nodeId: rallyTarget.id });
  }
}

function dominantPlayerCombatKind(state: SkirmishState): CombatUnitKind | null {
  const counts: Record<CombatUnitKind, number> = { spearman: 0, archer: 0, rider: 0 };
  for (const unit of state.units) {
    if (unit.side === "player" && unit.kind !== "villager") {
      counts[unit.kind]++;
    }
  }
  const entries = (Object.entries(counts) as [CombatUnitKind, number][]).sort((a, b) => b[1] - a[1]);
  if (entries[0][1] >= 3 && entries[0][1] > entries[1][1]) {
    return entries[0][0];
  }
  return null;
}

function hasProductionFor(state: SkirmishState, kind: CombatUnitKind): boolean {
  if (kind === "spearman") {
    return state.buildings.some(
      b => b.side === "rival" && (b.kind === "barracks" || b.kind === "forwardBarracks") && b.status === "built",
    );
  }
  return findBuilding(state.buildings, "rival", "rangeStable", "built") !== undefined;
}

function totalQueued(state: SkirmishState, kind: CombatUnitKind): number {
  let count = 0;
  for (const building of state.buildings) {
    if (building.side !== "rival" || building.status !== "built") continue;
    for (const item of building.queue) {
      if (item.kind === kind) count++;
    }
  }
  return count;
}

function chooseCombatUnitToQueue(state: SkirmishState, profile: AiProfile): CombatUnitKind {
  const playerDominant = dominantPlayerCombatKind(state);
  if (playerDominant) {
    const counter = COUNTER_TO_PLAYER[playerDominant];
    if (hasProductionFor(state, counter)) {
      const rivalPrimaryCount = state.units.filter(u => u.side === "rival" && u.kind === profile.primaryUnit).length
        + totalQueued(state, profile.primaryUnit);
      const rivalCounterCount = state.units.filter(u => u.side === "rival" && u.kind === counter).length
        + totalQueued(state, counter);
      // Maintain signature identity while mixing in real counters when the player skews their army.
      if (counter === profile.primaryUnit || rivalCounterCount < Math.max(2, rivalPrimaryCount)) {
        return counter;
      }
    }
  }

  if (hasProductionFor(state, profile.primaryUnit)) return profile.primaryUnit;
  if (hasProductionFor(state, profile.secondaryUnit)) return profile.secondaryUnit;
  return profile.primaryUnit;
}

function stepMacro(state: SkirmishState, profile: AiProfile, dispatch: (command: Command) => boolean): void {
  const keep = findBuilding(state.buildings, "rival", "keep", "built");
  if (!keep) return;

  manageVillagers(state, keep, profile, dispatch);

  const sideState = state.sides.rival;
  const resources = sideState.resources;
  const villagers = state.units.filter(u => u.side === "rival" && u.kind === "villager").length;
  const queuedVillagers = keep.queue.filter(item => item.kind === "villager").length;
  const totalVillagers = villagers + queuedVillagers;

  const signature = findBuilding(state.buildings, "rival", profile.signatureBuilding);
  const primary = findBuilding(state.buildings, "rival", profile.primaryBuilding);
  const secondary = findBuilding(state.buildings, "rival", profile.secondaryBuilding);
  const playerDominant = dominantPlayerCombatKind(state);
  const wantsCounterBuilding = playerDominant !== null
    && !hasProductionFor(state, COUNTER_TO_PLAYER[playerDominant]);

  // 1. Tendency-specific economy, signature structure, and tech priority.
  if (profile.tendency === "rush") {
    if (primary?.status === "footprint" && canAfford(resources, BUILDING_STATS[profile.primaryBuilding].cost)) {
      dispatch({ type: "build", side: "rival", kind: profile.primaryBuilding });
    }
    if (!signature && primary && primary.status !== "footprint"
      && canAfford(resources, BUILDING_STATS.forwardBarracks.cost)) {
      dispatch({
        type: "buildStructure",
        side: "rival",
        kind: "forwardBarracks",
        target: desiredSignatureTarget(state, keep, "forwardBarracks"),
      });
    }
    if (secondary?.status === "footprint"
      && (wantsCounterBuilding || state.elapsed >= 34)
      && signature !== undefined
      && canAfford(resources, BUILDING_STATS[profile.secondaryBuilding].cost)) {
      dispatch({ type: "build", side: "rival", kind: profile.secondaryBuilding });
    }
  } else if (profile.tendency === "boom") {
    if (!signature && canAfford(resources, BUILDING_STATS.econDepot.cost)) {
      dispatch({
        type: "buildStructure",
        side: "rival",
        kind: "econDepot",
        target: desiredSignatureTarget(state, keep, "econDepot"),
      });
    }
    if (totalVillagers < profile.targetVillagers && keep.queue.length < 2 && canAfford(resources, UNIT_STATS.villager.cost)) {
      dispatch({ type: "queue", side: "rival", kind: "villager" });
    }
    if (primary?.status === "footprint"
      && (totalVillagers >= 5 || state.elapsed >= 12)
      && canAfford(resources, BUILDING_STATS[profile.primaryBuilding].cost)) {
      dispatch({ type: "build", side: "rival", kind: profile.primaryBuilding });
    }
    if (secondary?.status === "footprint"
      && (wantsCounterBuilding || state.elapsed >= 38)
      && primary?.status === "built"
      && canAfford(resources, BUILDING_STATS[profile.secondaryBuilding].cost)) {
      dispatch({ type: "build", side: "rival", kind: profile.secondaryBuilding });
    }
  } else {
    // Tech: Range-Stable + War Forge + Steel Upgrade + balanced villagers.
    if (primary?.status === "footprint" && canAfford(resources, BUILDING_STATS[profile.primaryBuilding].cost)) {
      dispatch({ type: "build", side: "rival", kind: profile.primaryBuilding });
    }
    if (!signature && primary && primary.status !== "footprint" && canAfford(resources, BUILDING_STATS.forge.cost)) {
      dispatch({
        type: "buildStructure",
        side: "rival",
        kind: "forge",
        target: desiredSignatureTarget(state, keep, "forge"),
      });
    }
    if (signature?.status === "built" && sideState.upgradeTier === 0 && !sideState.upgrading) {
      if (canAfford(resources, TECH_UPGRADE_COST)) {
        dispatch({ type: "researchTech", side: "rival" });
      } else {
        // Hold Gold briefly once the War Forge finishes so Tech completes its signature upgrade promptly.
        if (totalVillagers < profile.targetVillagers && keep.queue.length < 1 && resources.food >= UNIT_STATS.villager.cost.food + TECH_UPGRADE_COST.food) {
          dispatch({ type: "queue", side: "rival", kind: "villager" });
        }
        return;
      }
    }
    if (totalVillagers < profile.targetVillagers && keep.queue.length < 2 && canAfford(resources, UNIT_STATS.villager.cost)) {
      dispatch({ type: "queue", side: "rival", kind: "villager" });
    }
    if (secondary?.status === "footprint"
      && (sideState.upgradeTier > 0 || sideState.upgrading || wantsCounterBuilding || state.elapsed >= 28)
      && canAfford(resources, BUILDING_STATS[profile.secondaryBuilding].cost)) {
      dispatch({ type: "build", side: "rival", kind: profile.secondaryBuilding });
    }
  }

  // 2. Replace lost villagers if below target.
  if (totalVillagers < profile.targetVillagers && keep.queue.length < 1 && canAfford(resources, UNIT_STATS.villager.cost)) {
    dispatch({ type: "queue", side: "rival", kind: "villager" });
  }

  // 3. Queue combat units (up to 2 attempts per macro tick so twin Barracks pump fast).
  for (let attempt = 0; attempt < 2; attempt++) {
    const chosen = chooseCombatUnitToQueue(state, profile);
    if (!hasProductionFor(state, chosen) || !canAfford(resources, UNIT_STATS[chosen].cost)) break;
    if (!dispatch({ type: "queue", side: "rival", kind: chosen })) {
      const fallback = chosen === profile.primaryUnit ? profile.secondaryUnit : profile.primaryUnit;
      if (hasProductionFor(state, fallback) && canAfford(resources, UNIT_STATS[fallback].cost)) {
        dispatch({ type: "queue", side: "rival", kind: fallback });
      }
      break;
    }
  }

  // 4. Mark AI as scouted once its signature structure or clear tendency tell is visible on the map.
  if (!state.ai.scouted) {
    const signatureStarted = state.buildings.some(
      b => b.side === "rival" && b.kind === profile.signatureBuilding && b.status !== "footprint",
    );
    if (signatureStarted || (profile.tendency === "boom" && villagers >= 5)) {
      state.ai.scouted = true;
    }
  }
}

function isUnitCommittedTo(unit: Unit, target: Vec2, tolerance = 48): boolean {
  if (distanceBetween(unit, target) <= tolerance) return true;
  if (unit.order.type === "attackMove" && distanceBetween(unit.order.target, target) <= tolerance) return true;
  return false;
}

function orderSquad(
  units: readonly Unit[],
  target: Vec2,
  dispatch: (command: Command) => boolean,
  tolerance = 48,
): void {
  const needsOrder = units.filter(u => !isUnitCommittedTo(u, target, tolerance));
  if (needsOrder.length === 0) return;
  dispatch({ type: "attackMove", side: "rival", unitIds: needsOrder.map(u => u.id), target });
}

function pickShrineTargets(state: SkirmishState, profile: AiProfile): SacredShrine[] {
  const byLabel = new Map(state.shrines.map(s => [s.label, s]));
  const ordered = profile.shrineOrder
    .map(label => byLabel.get(label))
    .filter((s): s is SacredShrine => s !== undefined);
  const unowned = ordered.filter(s => s.owner !== "rival");
  const owned = ordered.filter(s => s.owner === "rival");
  return [...unowned, ...owned];
}

function stepTactics(state: SkirmishState, profile: AiProfile, dispatch: (command: Command) => boolean): void {
  const rivalKeep = findBuilding(state.buildings, "rival", "keep", "built");
  const playerKeep = findBuilding(state.buildings, "player", "keep", "built");
  if (!rivalKeep || !playerKeep) return;

  const combatUnits = state.units.filter(u => u.side === "rival" && u.kind !== "villager");
  if (combatUnits.length === 0) return;

  // Priority 1: Defend rival Keep / base against nearby player raiders.
  const homeThreat = state.units
    .filter(u => u.side === "player" && distanceBetween(u, rivalKeep) <= HOME_DEFENSE_RADIUS)
    .sort((a, b) => distanceBetween(a, rivalKeep) - distanceBetween(b, rivalKeep))[0];
  if (homeThreat) {
    orderSquad(combatUnits, { x: homeThreat.x, y: homeThreat.y }, dispatch, 60);
    return;
  }

  // Priority 2: Contest player's 2-Shrine victory clock immediately.
  if (countControlledShrines(state.shrines, "player") >= 2) {
    const targetShrine = state.shrines
      .filter(s => s.owner === "player")
      .sort((a, b) => distanceBetween(a, rivalKeep) - distanceBetween(b, rivalKeep))[0];
    if (targetShrine) {
      orderSquad(combatUnits, { x: targetShrine.x, y: targetShrine.y }, dispatch, targetShrine.radius * 0.75);
      return;
    }
  }

  const readyForWave = combatUnits.length >= profile.firstWaveSize
    || (profile.tendency === "rush" && state.elapsed >= 10)
    || state.elapsed >= 26;
  if (!readyForWave) return;

  const rivalShrines = countControlledShrines(state.shrines, "rival");
  const playerCombatCount = state.units.filter(u => u.side === "player" && u.kind !== "villager").length;
  const targets = pickShrineTargets(state, profile);

  // Priority 3: If rival already holds >= 2 Shrines, garrison them and push surplus onto player Keep.
  if (rivalShrines >= 2) {
    const held = state.shrines.filter(s => s.owner === "rival");
    const garrisonPerShrine = Math.min(2, Math.floor(combatUnits.length / held.length));
    const remaining = [...combatUnits];
    for (const shrine of held) {
      remaining.sort((a, b) => distanceBetween(a, shrine) - distanceBetween(b, shrine));
      const guards = remaining.splice(0, garrisonPerShrine);
      orderSquad(guards, { x: shrine.x, y: shrine.y }, dispatch, shrine.radius * 0.75);
    }
    if (remaining.length >= 2) {
      orderSquad(remaining, { x: playerKeep.x, y: playerKeep.y }, dispatch, 56);
    }
    return;
  }

  // Priority 4: Overwhelming army pushes straight for the player Keep while claiming a Shrine.
  if (combatUnits.length >= profile.pushThreshold && combatUnits.length >= Math.max(5, Math.ceil(playerCombatCount * 1.5))) {
    const capturers = combatUnits.slice(0, 2);
    const strikers = combatUnits.slice(2);
    if (targets[0]) {
      orderSquad(capturers, { x: targets[0].x, y: targets[0].y }, dispatch, targets[0].radius * 0.75);
    }
    orderSquad(strikers, { x: playerKeep.x, y: playerKeep.y }, dispatch, 56);
    return;
  }

  // Priority 5: Seize 2 Sacred Shrines according to tendency order.
  if (targets.length >= 2 && combatUnits.length >= 4) {
    const split = Math.ceil(combatUnits.length / 2);
    orderSquad(combatUnits.slice(0, split), { x: targets[0].x, y: targets[0].y }, dispatch, targets[0].radius * 0.75);
    orderSquad(combatUnits.slice(split), { x: targets[1].x, y: targets[1].y }, dispatch, targets[1].radius * 0.75);
  } else if (targets[0]) {
    orderSquad(combatUnits, { x: targets[0].x, y: targets[0].y }, dispatch, targets[0].radius * 0.75);
  }
}

export function stepAi(state: SkirmishState, dispatch: (command: Command) => boolean): void {
  if (!state.ai.enabled || state.result) return;
  const profile = AI_PROFILES[state.ai.tendency];

  if (state.tick >= state.ai.nextMacroTick) {
    state.ai.nextMacroTick = state.tick + MACRO_INTERVAL_TICKS;
    stepMacro(state, profile, dispatch);
  }

  if (state.tick >= state.ai.nextTacticTick) {
    state.ai.nextTacticTick = state.tick + TACTIC_INTERVAL_TICKS;
    stepTactics(state, profile, dispatch);
  }
}
