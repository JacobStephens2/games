export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 720;
export const FIXED_DT = 1 / 60;
export const MAX_QUEUE_LENGTH = 5;

export type Side = "player" | "rival";
export type ResourceKind = "food" | "gold";
export type UnitKind = "villager" | "spearman" | "archer" | "rider";
export type CombatUnitKind = Exclude<UnitKind, "villager">;
export type BuildingKind = "keep" | "barracks" | "rangeStable";
export type BuildableKind = Exclude<BuildingKind, "keep">;
export type BuildingStatus = "footprint" | "building" | "built";
export type RunResult = "victory" | "defeat" | "draw";

export interface Vec2 {
  x: number;
  y: number;
}

export interface ResourceCost {
  food: number;
  gold: number;
}

export interface UnitStats {
  kind: UnitKind;
  label: string;
  hotkey: "Q" | "W" | "E" | "R";
  trainedAt: BuildingKind;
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
  hotkey?: "B" | "N";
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

export const UNIT_STATS: Readonly<Record<UnitKind, UnitStats>> = {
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
    trainedAt: "rangeStable",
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
    trainedAt: "rangeStable",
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
  rangeStable: {
    kind: "rangeStable",
    label: "Range-Stable",
    shortLabel: "RANGE",
    hotkey: "N",
    cost: { food: 60, gold: 25 },
    buildTime: 2.5,
    maxHp: 360,
    radius: 26,
  },
};

export function formatCost(cost: ResourceCost): string {
  return cost.gold > 0 ? `${cost.food}F ${cost.gold}G` : `${cost.food}F`;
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

export type UnitOrder =
  | { type: "idle" }
  | { type: "move"; target: Vec2; path: Vec2[] }
  | { type: "attackMove"; target: Vec2; path: Vec2[] }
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

export interface VisualEffect {
  kind: "move" | "attackMove" | "attackTarget" | "gather" | "slash";
  x: number;
  y: number;
  age: number;
  duration: number;
}

export interface SideState {
  resources: ResourceCost;
  unitsTrained: number;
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
  nextEntityId: number;
  map: MapLayout;
  sides: Record<Side, SideState>;
  buildings: Building[];
  nodes: ResourceNode[];
  units: Unit[];
  projectiles: Projectile[];
  effects: VisualEffect[];
}

export type Command =
  | { type: "build"; side: Side; kind: BuildableKind }
  | { type: "queue"; side: Side; kind: UnitKind }
  | { type: "move"; side: Side; unitIds: number[]; target: Vec2 }
  | { type: "attackMove"; side: Side; unitIds: number[]; target: Vec2 }
  | { type: "attackTarget"; side: Side; unitIds: number[]; targetId: number }
  | { type: "gather"; side: Side; unitIds: number[]; nodeId: number }
  | { type: "setRallyNode"; side: Side; nodeId: number };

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

export function distanceBetween(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function damageForMatchup(attacker: UnitKind, defender: UnitKind | null): number {
  const stats = UNIT_STATS[attacker];
  if (defender && stats.counterTarget === defender) {
    return stats.damage * stats.counterMultiplier;
  }
  return stats.damage;
}
