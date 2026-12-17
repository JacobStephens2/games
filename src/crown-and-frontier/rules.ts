export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 720;
export const FIXED_DT = 1 / 60;
export const MAX_QUEUE_LENGTH = 5;
export const SHRINE_CAPTURE_RADIUS = 58;
export const SHRINE_CAPTURE_TIME = 5.0;
export const SHRINE_DECAY_FACTOR = 0.5;
export const SHRINE_VICTORY_SECONDS = 90;
export const SHRINE_VICTORY_REQUIRED = 2;
export const TECH_UPGRADE_COST: Readonly<ResourceCost> = { food: 80, gold: 60 };
export const TECH_UPGRADE_TIME = 7.5;
export const TECH_DAMAGE_MULTIPLIER = 1.2;
export const TECH_HP_MULTIPLIER = 1.15;

export type Side = "player" | "rival";
export type ResourceKind = "food" | "gold";
export type UnitKind = "villager" | "spearman" | "archer" | "rider";
export type CombatUnitKind = Exclude<UnitKind, "villager">;
export type SignatureBuildingKind = "forwardBarracks" | "econDepot" | "forge";
export type BuildingKind = "keep" | BuildableKind | SignatureBuildingKind;
export type BuildableKind = "barracks" | "range" | "stable";
export type BuildingStatus = "footprint" | "building" | "built";
export type RunResult = "victory" | "defeat" | "draw";
export type VictoryReason = "keepRaze" | "sacredShrines" | "mutualKeepRaze" | "surrender";
export type ShrineLabel = "Center" | "North" | "South";
export type AiTendency = "rush" | "boom" | "tech";

export const AI_TENDENCIES: readonly AiTendency[] = ["rush", "boom", "tech"];

export const AI_TENDENCY_LABELS: Readonly<Record<AiTendency, string>> = {
  rush: "Rush",
  boom: "Boom",
  tech: "Tech",
};

export const VICTORY_REASON_LABELS: Readonly<Record<VictoryReason, string>> = {
  keepRaze: "Keep Raze",
  sacredShrines: "Sacred Shrines",
  mutualKeepRaze: "Mutual Keep Raze",
  surrender: "Surrender",
};

export interface Vec2 {
  x: number;
  y: number;
}

export interface ResourceCost {
  food: number;
  gold: number;
}

export interface UnitStats<K extends UnitKind = UnitKind> {
  kind: K;
  label: string;
  hotkey: "Q" | "W" | "E" | "R";
  trainedAt: K extends "villager" ? "keep" : BuildableKind;
  cost: ResourceCost;
  trainTime: number;
  maxHp: number;
  radius: number;
  speed: number;
  range: number;
  aggroRadius: number;
  damage: number;
  attackCooldown: number;
  projectileSpeed: number;
  counterTarget?: CombatUnitKind;
  counterMultiplier: number;
}

export interface BuildingStats {
  kind: BuildingKind;
  label: string;
  shortLabel: string;
  hotkey?: "B" | "N" | "V";
  cost: ResourceCost;
  buildTime: number;
  maxHp: number;
  radius: number;
}

export const STARTING_RESOURCES: Readonly<ResourceCost> = {
  food: 260,
  gold: 120,
};

export const STARTING_VILLAGER_OFFSETS: readonly { offset: Vec2; resource: ResourceKind }[] = [
  { offset: { x: -16, y: -46 }, resource: "food" },
  { offset: { x: 14, y: -46 }, resource: "food" },
  { offset: { x: 34, y: 34 }, resource: "gold" },
];

export const STARTING_VANGUARD_OFFSETS: readonly { kind: CombatUnitKind; offset: Vec2 }[] = [
  { kind: "spearman", offset: { x: 186, y: -62 } },
  { kind: "spearman", offset: { x: 194, y: -28 } },
  { kind: "archer", offset: { x: 158, y: -88 } },
  { kind: "rider", offset: { x: 214, y: -84 } },
];

export const VILLAGER_CARRY_CAPACITY = 10;
export const VILLAGER_GATHER_RATE = 5; // resources per second at node

export const UNIT_STATS: { readonly [K in UnitKind]: UnitStats<K> } = {
  villager: {
    kind: "villager",
    label: "Villager",
    hotkey: "Q",
    trainedAt: "keep",
    cost: { food: 50, gold: 0 },
    trainTime: 4.0,
    maxHp: 45,
    radius: 10,
    speed: 82,
    range: 20,
    aggroRadius: 0,
    damage: 3,
    attackCooldown: 1.2,
    projectileSpeed: 0,
    counterMultiplier: 1,
  },
  spearman: {
    kind: "spearman",
    label: "Spearman",
    hotkey: "W",
    trainedAt: "barracks",
    cost: { food: 50, gold: 15 },
    trainTime: 3.5,
    maxHp: 120,
    radius: 11,
    speed: 95,
    range: 24,
    aggroRadius: 180,
    damage: 12,
    attackCooldown: 0.9,
    projectileSpeed: 0,
    counterTarget: "rider",
    counterMultiplier: 2.2,
  },
  archer: {
    kind: "archer",
    label: "Archer",
    hotkey: "E",
    trainedAt: "range",
    cost: { food: 35, gold: 35 },
    trainTime: 3.5,
    maxHp: 75,
    radius: 10,
    speed: 108,
    range: 145,
    aggroRadius: 195,
    damage: 12,
    attackCooldown: 0.95,
    projectileSpeed: 460,
    counterTarget: "spearman",
    counterMultiplier: 2.1,
  },
  rider: {
    kind: "rider",
    label: "Rider",
    hotkey: "R",
    trainedAt: "stable",
    cost: { food: 60, gold: 40 },
    trainTime: 4.5,
    maxHp: 130,
    radius: 13,
    speed: 155,
    range: 26,
    aggroRadius: 185,
    damage: 16,
    attackCooldown: 0.95,
    projectileSpeed: 0,
    counterTarget: "archer",
    counterMultiplier: 2.0,
  },
};

export const BUILDING_STATS: Readonly<Record<BuildingKind, BuildingStats>> = {
  keep: {
    kind: "keep",
    label: "Keep",
    shortLabel: "KEEP",
    cost: { food: 0, gold: 0 },
    buildTime: 0,
    maxHp: 750,
    radius: 34,
  },
  barracks: {
    kind: "barracks",
    label: "Barracks",
    shortLabel: "BARRACKS",
    hotkey: "B",
    cost: { food: 60, gold: 0 },
    buildTime: 2.0,
    maxHp: 360,
    radius: 26,
  },
  range: {
    kind: "range",
    label: "Range",
    shortLabel: "RANGE",
    hotkey: "N",
    cost: { food: 40, gold: 10 },
    buildTime: 2.5,
    maxHp: 360,
    radius: 26,
  },
  stable: {
    kind: "stable",
    label: "Stable",
    shortLabel: "STABLE",
    hotkey: "V",
    cost: { food: 45, gold: 15 },
    buildTime: 2.5,
    maxHp: 360,
    radius: 26,
  },
  forwardBarracks: {
    kind: "forwardBarracks",
    label: "Forward Barracks",
    shortLabel: "FWD BARRACKS",
    cost: { food: 75, gold: 20 },
    buildTime: 2.5,
    maxHp: 320,
    radius: 24,
  },
  econDepot: {
    kind: "econDepot",
    label: "Field Mill",
    shortLabel: "FIELD MILL",
    cost: { food: 65, gold: 0 },
    buildTime: 2.0,
    maxHp: 300,
    radius: 22,
  },
  forge: {
    kind: "forge",
    label: "War Forge",
    shortLabel: "WAR FORGE",
    cost: { food: 70, gold: 45 },
    buildTime: 2.8,
    maxHp: 340,
    radius: 24,
  },
};

export function isSignatureBuilding(kind: BuildingKind): kind is SignatureBuildingKind {
  return kind === "forwardBarracks" || kind === "econDepot" || kind === "forge";
}

export function formatCost(cost: ResourceCost): string {
  return cost.gold > 0 ? `${cost.food}F ${cost.gold}G` : `${cost.food}F`;
}

export function canAfford(resources: ResourceCost, cost: ResourceCost): boolean {
  return resources.food >= cost.food && resources.gold >= cost.gold;
}

export interface QueueItem {
  kind: UnitKind;
  remaining: number;
  total: number;
}

export interface Building {
  id: number;
  side: Side;
  kind: BuildingKind;
  x: number;
  y: number;
  radius: number;
  status: BuildingStatus;
  buildProgress: number;
  hp: number;
  maxHp: number;
  queue: QueueItem[];
  rallyPoint: Vec2;
  rallyNodeId: number | null;
}

export interface ResourceNode {
  id: number;
  kind: ResourceKind;
  x: number;
  y: number;
  radius: number;
  amount: number;
  maxAmount: number;
}

export interface Obstacle {
  id: number;
  kind: "woodline" | "ridge";
  x: number;
  y: number;
  radius: number;
}

export interface ChokeRamp {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  angle: number;
}

// A waypoint is shared by the squad. Each unit has its own formation target.
// Only the active leg has a path, calculated from where the previous leg finished.
export type QueuedOrder =
  | { type: "move" | "attackMove"; target: Vec2; waypoint: Vec2 }
  | { type: "attackTarget"; targetId: number }
  | { type: "gather"; nodeId: number };

export type UnitOrder =
  | { type: "idle" }
  | { type: "move" | "attackMove"; target: Vec2; waypoint?: Vec2; path: Vec2[] }
  | { type: "attackTarget"; targetId: number }
  | { type: "gather"; nodeId: number; phase: "toNode" | "harvesting" | "returning" };

export interface Unit {
  id: number;
  side: Side;
  kind: UnitKind;
  x: number;
  y: number;
  facing: number;
  radius: number;
  hp: number;
  maxHp: number;
  cooldown: number;
  carryKind: ResourceKind | null;
  carryAmount: number;
  order: UnitOrder;
  queuedOrders: QueuedOrder[];
  hitFlash: number;
}

export interface Projectile {
  id: number;
  side: Side;
  x: number;
  y: number;
  targetId: number;
  targetX: number;
  targetY: number;
  speed: number;
  damage: number;
}

export interface SacredShrine {
  id: number;
  label: ShrineLabel;
  x: number;
  y: number;
  radius: number;
  owner: Side | null;
  /** Signed capture progress in [-1, 1]: -1 = rival owned, 0 = neutral, +1 = player owned. */
  captureProgress: number;
  capturingSide: Side | null;
  contested: boolean;
}

export interface VisualEffect {
  kind: "move" | "attackMove" | "attackTarget" | "gather" | "slash" | "burst" | "techUpgrade" | "alert";
  x: number;
  y: number;
  age: number;
  duration: number;
}

export type SimEvent =
  | { type: "shrineCaptured"; shrineId: number; label: ShrineLabel; side: Side }
  | { type: "shrineNeutralized"; shrineId: number; label: ShrineLabel; previousOwner: Side }
  | { type: "shrineContested"; shrineId: number; label: ShrineLabel }
  | { type: "shrineCountdownMilestone"; side: Side; remainingSeconds: number }
  | { type: "combatHit"; ranged: boolean; x: number; y: number }
  | { type: "unitSlain"; side: Side; kind: UnitKind; x: number; y: number }
  | { type: "keepUnderAttack"; side: Side; x: number; y: number }
  | { type: "buildingBuilt"; side: Side; kind: BuildingKind; x: number; y: number }
  | { type: "techResearched"; side: Side; tier: number }
  | { type: "runEnded"; result: RunResult; reason: VictoryReason };

export interface AiState {
  enabled: boolean;
  tendency: AiTendency;
  nextMacroTick: number;
  nextTacticTick: number;
}

export interface SideState {
  resources: ResourceCost;
  unitsTrained: number;
  shrineHoldSeconds: number;
  upgradeTier: number;
  upgrading: boolean;
  upgradeProgress: number;
}

export interface MapLayout {
  width: number;
  height: number;
  navCols: number;
  navRows: number;
  navCellSize: number;
  blockedCells: Uint8Array;
  obstacles: Obstacle[];
  ramps: ChokeRamp[];
}

export interface SkirmishState {
  seed: string;
  tick: number;
  elapsed: number;
  result: RunResult | null;
  victoryReason: VictoryReason | null;
  nextEntityId: number;
  map: MapLayout;
  sides: Record<Side, SideState>;
  buildings: Building[];
  nodes: ResourceNode[];
  shrines: SacredShrine[];
  ai: AiState;
  units: Unit[];
  projectiles: Projectile[];
  effects: VisualEffect[];
  events: SimEvent[];
}

export type Command =
  | { type: "build"; side: Side; kind: BuildableKind }
  | { type: "buildStructure"; side: Side; kind: SignatureBuildingKind; target: Vec2 }
  | { type: "researchTech"; side: Side }
  | { type: "queue"; side: Side; kind: UnitKind }
  | { type: "move"; side: Side; unitIds: number[]; append?: boolean; target: Vec2 }
  | { type: "attackMove"; side: Side; unitIds: number[]; append?: boolean; target: Vec2 }
  | { type: "attackTarget"; side: Side; unitIds: number[]; append?: boolean; targetId: number }
  | { type: "gather"; side: Side; unitIds: number[]; append?: boolean; nodeId: number }
  | { type: "setRallyPoint"; side: Side; buildingId: number; target: Vec2 | null }
  | { type: "setRallyNode"; side: Side; nodeId: number }
  | { type: "surrender"; side: Side };

export function opponentOf(side: Side): Side {
  return side === "player" ? "rival" : "player";
}

export function findBuilding(
  buildings: readonly Building[],
  side: Side,
  kind: BuildingKind,
  status?: BuildingStatus,
): Building | undefined {
  return buildings.find(
    building => building.side === side && building.kind === kind && (status === undefined || building.status === status),
  );
}

export function chooseVillagerRallyNode(state: SkirmishState, keep: Building): ResourceNode | undefined {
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

export function canRally(building: Building): boolean {
  return building.status !== "footprint" && building.hp > 0
    && (!isSignatureBuilding(building.kind) || building.kind === "forwardBarracks");
}

export function canBuildingTrain(building: Building, kind: UnitKind): boolean {
  if (kind === "spearman") {
    return building.kind === "barracks" || building.kind === "forwardBarracks";
  }
  return building.kind === UNIT_STATS[kind].trainedAt;
}

export function findNearestNode(
  nodes: readonly ResourceNode[],
  from: Vec2,
  kind?: ResourceKind,
  skipId?: number,
): ResourceNode | undefined {
  let best: ResourceNode | undefined;
  let bestDist = Infinity;
  for (const node of nodes) {
    if (node.amount <= 0 || node.id === skipId) continue;
    if (kind && node.kind !== kind) continue;
    const dist = distanceBetween(node, from);
    if (dist < bestDist) {
      bestDist = dist;
      best = node;
    }
  }
  return best;
}

export function distanceBetween(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Shrines that advance a side's victory clock: owned and not contested. A rival unit
 * standing on a held Shrine pauses the clock, as with Age of Empires IV's Sacred Sites.
 */
export function countClockShrines(shrines: readonly SacredShrine[], side: Side): number {
  return shrines.filter(shrine => shrine.owner === side && !shrine.contested).length;
}

export function countControlledShrines(shrines: readonly SacredShrine[], side: Side): number {
  let count = 0;
  for (const shrine of shrines) {
    if (shrine.owner === side) count++;
  }
  return count;
}

export type ShrineDisplayState =
  | { kind: "contested" }
  | { kind: "owned"; side: Side }
  | { kind: "capturing"; side: Side }
  | { kind: "neutral" };

export function shrineDisplayState(shrine: SacredShrine): ShrineDisplayState {
  if (shrine.contested) return { kind: "contested" };
  if (shrine.owner) return { kind: "owned", side: shrine.owner };
  if (shrine.captureProgress > 0) return { kind: "capturing", side: "player" };
  if (shrine.captureProgress < 0) return { kind: "capturing", side: "rival" };
  return { kind: "neutral" };
}

export function maxHpForUnit(kind: UnitKind, upgradeTier = 0): number {
  const base = UNIT_STATS[kind].maxHp;
  return kind !== "villager" && upgradeTier > 0 ? Math.round(base * TECH_HP_MULTIPLIER) : base;
}

export function damageForMatchup(attacker: UnitKind, defender: UnitKind | null, upgradeTier = 0): number {
  const stats = UNIT_STATS[attacker];
  const base = defender && stats.counterTarget === defender
    ? stats.damage * stats.counterMultiplier
    : stats.damage;
  return upgradeTier > 0 ? base * TECH_DAMAGE_MULTIPLIER : base;
}
