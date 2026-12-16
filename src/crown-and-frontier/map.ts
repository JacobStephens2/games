import { createRandom } from "../kit/seed";
import {
  BUILDING_STATS,
  type Building,
  type ChokeRamp,
  distanceBetween,
  type MapLayout,
  type Obstacle,
  type ResourceNode,
  type SacredShrine,
  SHRINE_CAPTURE_RADIUS,
  type ShrineLabel,
  type Side,
  STARTING_VANGUARD_OFFSETS,
  STARTING_VILLAGER_OFFSETS,
  type Vec2,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";

const NAV_CELL_SIZE = 30;
const NAV_COLS = WORLD_WIDTH / NAV_CELL_SIZE;
const NAV_ROWS = WORLD_HEIGHT / NAV_CELL_SIZE;
const OBSTACLE_NAV_MARGIN = 10;

export function mirrorPoint(point: Vec2): Vec2 {
  return {
    x: WORLD_WIDTH - point.x,
    y: WORLD_HEIGHT - point.y,
  };
}

export function clampToWorld(point: Vec2, margin = 22): Vec2 {
  return {
    x: Math.max(margin, Math.min(WORLD_WIDTH - margin, point.x)),
    y: Math.max(margin, Math.min(WORLD_HEIGHT - margin, point.y)),
  };
}

export function defaultRallyPoint(pos: Vec2, radius: number): Vec2 {
  const angle = Math.atan2(WORLD_HEIGHT / 2 - pos.y, WORLD_WIDTH / 2 - pos.x);
  return clampToWorld({
    x: pos.x + Math.cos(angle) * (radius + 46),
    y: pos.y + Math.sin(angle) * (radius + 46),
  });
}

export function createBuilding(
  id: number,
  side: Side,
  kind: Building["kind"],
  pos: Vec2,
  status: Building["status"],
): Building {
  const stats = BUILDING_STATS[kind];
  return {
    id,
    side,
    kind,
    x: pos.x,
    y: pos.y,
    radius: stats.radius,
    status,
    buildProgress: status === "built" ? 1 : 0,
    hp: status === "built" ? stats.maxHp : status === "building" ? 1 : 0,
    maxHp: stats.maxHp,
    queue: [],
    rallyPoint: defaultRallyPoint(pos, stats.radius),
    rallyNodeId: null,
  };
}

function pointInsideRamp(point: Vec2, ramp: ChokeRamp): boolean {
  const dx = point.x - ramp.x;
  const dy = point.y - ramp.y;
  const cos = Math.cos(-ramp.angle);
  const sin = Math.sin(-ramp.angle);
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;
  return Math.abs(localX) <= ramp.width * 0.56 && Math.abs(localY) <= ramp.height * 0.72;
}

export interface GeneratedMap {
  map: MapLayout;
  buildings: Building[];
  nodes: ResourceNode[];
  shrines: SacredShrine[];
  nextEntityId: number;
}

export function generateMap(seed: string): GeneratedMap {
  const random = createRandom(seed);
  let nextId = 1;
  const allocId = () => nextId++;

  const playerKeepPos: Vec2 = {
    x: Math.round(random.range(138, 174)),
    y: Math.round(random.range(478, 548)),
  };
  const rivalKeepPos = mirrorPoint(playerKeepPos);

  const playerBarracksPos: Vec2 = {
    x: playerKeepPos.x + 118,
    y: playerKeepPos.y - 36,
  };
  const rivalBarracksPos = mirrorPoint(playerBarracksPos);

  const playerRangePos: Vec2 = {
    x: playerKeepPos.x + 76,
    y: playerKeepPos.y - 122,
  };
  const rivalRangePos = mirrorPoint(playerRangePos);

  const playerStablePos: Vec2 = {
    x: playerKeepPos.x + 160,
    y: playerKeepPos.y + 20,
  };

  const buildings: Building[] = [
    createBuilding(allocId(), "player", "keep", playerKeepPos, "built"),
    createBuilding(allocId(), "rival", "keep", rivalKeepPos, "built"),
    createBuilding(allocId(), "player", "barracks", playerBarracksPos, "footprint"),
    createBuilding(allocId(), "rival", "barracks", rivalBarracksPos, "footprint"),
    createBuilding(allocId(), "player", "range", playerRangePos, "footprint"),
    createBuilding(allocId(), "rival", "range", rivalRangePos, "footprint"),
    createBuilding(allocId(), "player", "stable", playerStablePos, "footprint"),
    createBuilding(allocId(), "rival", "stable", mirrorPoint(playerStablePos), "footprint"),
  ];

  // Symmetric-fair Food and Gold resource nodes (180° mirrored pairs).
  const homeFoodPos: Vec2 = {
    x: Math.round(playerKeepPos.x - random.range(20, 42)),
    y: Math.round(playerKeepPos.y - random.range(106, 124)),
  };
  const homeGoldPos: Vec2 = {
    x: Math.round(playerKeepPos.x + random.range(76, 104)),
    y: Math.round(Math.min(WORLD_HEIGHT - 68, playerKeepPos.y + random.range(74, 92))),
  };
  const flankFoodPos: Vec2 = {
    x: Math.round(random.range(382, 442)),
    y: Math.round(random.range(568, 622)),
  };
  const midGoldPos: Vec2 = {
    x: Math.round(random.range(412, 466)),
    y: Math.round(random.range(148, 210)),
  };

  const nodes: ResourceNode[] = [];
  const addNodePair = (
    kind: ResourceNode["kind"],
    pos: Vec2,
    amount: number,
  ) => {
    const mirror = mirrorPoint(pos);
    nodes.push(
      {
        id: allocId(),
        kind,
        x: pos.x,
        y: pos.y,
        radius: 21,
        amount,
        maxAmount: amount,
      },
      {
        id: allocId(),
        kind,
        x: mirror.x,
        y: mirror.y,
        radius: 21,
        amount,
        maxAmount: amount,
      },
    );
  };

  addNodePair("food", homeFoodPos, 900);
  addNodePair("gold", homeGoldPos, 700);
  addNodePair("food", flankFoodPos, 750);
  addNodePair("gold", midGoldPos, 900);

  // Set default Keep rally nodes to each side's home Food node.
  buildings[0].rallyNodeId = nodes[0].id;
  buildings[1].rallyNodeId = nodes[1].id;

  // Symmetric central frontier ridge with 3 passable Choke Ramps.
  const ridgeTilt = random.range(-0.16, 0.16);
  const ridgeXAt = (y: number) => WORLD_WIDTH / 2 + ridgeTilt * (y - WORLD_HEIGHT / 2);
  const rampAngle = Math.atan2(1, ridgeTilt) - Math.PI / 2;
  const flankOffset = Math.round(random.range(204, 234));
  const centerRampY = WORLD_HEIGHT / 2;
  const northRampY = centerRampY - flankOffset;
  const southRampY = centerRampY + flankOffset;

  const northRampX = Math.round(ridgeXAt(northRampY));
  const ramps: ChokeRamp[] = [
    { id: allocId(), x: Math.round(ridgeXAt(centerRampY)), y: centerRampY, width: 102, height: 54, angle: rampAngle },
    { id: allocId(), x: northRampX, y: northRampY, width: 92, height: 52, angle: rampAngle },
    { id: allocId(), x: WORLD_WIDTH - northRampX, y: southRampY, width: 92, height: 52, angle: rampAngle },
  ];

  const clearSites: Vec2[] = [
    ...buildings.map(b => ({ x: b.x, y: b.y })),
    ...nodes.map(n => ({ x: n.x, y: n.y })),
  ];
  const unitSpawnSites: Vec2[] = [];
  for (const { offset } of [...STARTING_VILLAGER_OFFSETS, ...STARTING_VANGUARD_OFFSETS]) {
    const playerSpawn = clampToWorld({ x: playerKeepPos.x + offset.x, y: playerKeepPos.y + offset.y });
    unitSpawnSites.push(playerSpawn, mirrorPoint(playerSpawn));
  }

  const isClearOfSitesAndRamps = (pos: Vec2, radius: number, kind: Obstacle["kind"]): boolean => {
    for (const site of clearSites) {
      if (distanceBetween(pos, site) < radius + 74) return false;
    }
    for (const spawn of unitSpawnSites) {
      if (distanceBetween(pos, spawn) < radius + 34) return false;
    }
    for (const ramp of ramps) {
      const rampClearance = kind === "ridge" ? ramp.height * 0.52 : ramp.width * 0.56;
      if (distanceBetween(pos, ramp) < radius + rampClearance) return false;
    }
    return pos.x >= radius + 12 && pos.x <= WORLD_WIDTH - radius - 12
      && pos.y >= radius + 12 && pos.y <= WORLD_HEIGHT - radius - 12;
  };

  const obstacles: Obstacle[] = [];
  const addObstaclePair = (kind: Obstacle["kind"], pos: Vec2, radius: number) => {
    const rounded: Vec2 = { x: Math.round(pos.x), y: Math.round(pos.y) };
    const mirror = mirrorPoint(rounded);
    if (!isClearOfSitesAndRamps(rounded, radius, kind) || !isClearOfSitesAndRamps(mirror, radius, kind)) return;
    obstacles.push(
      { id: allocId(), kind, x: rounded.x, y: rounded.y, radius },
      { id: allocId(), kind, x: mirror.x, y: mirror.y, radius },
    );
  };

  // Place solid cliff/ridge segments between ramps (mirrored top/bottom) so armies funnel through choke ramps.
  const ridgeSteps = [0.28, 0.42, 0.56, 0.70];
  for (const t of ridgeSteps) {
    const y = northRampY + (centerRampY - northRampY) * t;
    const wobble = random.range(-7, 7);
    addObstaclePair("ridge", { x: ridgeXAt(y) + wobble, y }, Math.round(random.range(24, 29)));
  }
  // Outer cap cliffs closing the top and bottom edges of the central frontier ridge.
  for (const offset of [60, 96]) {
    const capY = northRampY - offset;
    if (capY >= 32) {
      addObstaclePair("ridge", { x: ridgeXAt(capY), y: capY }, 24);
    }
  }

  // Symmetric woodlines framing flanks and mid approaches.
  const groveCenters: Vec2[] = [
    { x: random.range(48, 72), y: random.range(596, 650) },
    { x: random.range(248, 308), y: random.range(118, 166) },
    { x: random.range(368, 424), y: random.range(340, 404) },
  ];

  for (const center of groveCenters) {
    const offsets: Vec2[] = [
      { x: 0, y: 0 },
      { x: random.range(22, 34), y: random.range(-16, 16) },
      { x: random.range(-28, -16), y: random.range(12, 28) },
      { x: random.range(-12, 18), y: random.range(-30, -18) },
    ];
    for (const offset of offsets) {
      addObstaclePair(
        "woodline",
        { x: center.x + offset.x, y: center.y + offset.y },
        Math.round(random.range(19, 25)),
      );
    }
  }

  const blockedCells = buildNavGrid(obstacles, ramps);

  const shrineLabels: readonly ShrineLabel[] = ["Center", "North", "South"];
  const shrines: SacredShrine[] = ramps.slice(0, 3).map((ramp, index) => ({
    id: allocId(),
    label: shrineLabels[index],
    x: ramp.x,
    y: ramp.y,
    radius: SHRINE_CAPTURE_RADIUS,
    owner: null,
    captureProgress: 0,
    capturingSide: null,
    contested: false,
  }));

  return {
    map: {
      width: WORLD_WIDTH,
      height: WORLD_HEIGHT,
      navCols: NAV_COLS,
      navRows: NAV_ROWS,
      navCellSize: NAV_CELL_SIZE,
      blockedCells,
      obstacles,
      ramps,
    },
    buildings,
    nodes,
    shrines,
    nextEntityId: nextId,
  };
}

function isBlockedByObstacle(point: Vec2, obstacle: Obstacle, margin: number): boolean {
  // A point outside the obstacle's bounding square cannot be inside its clearance radius.
  const clearance = obstacle.radius + margin;
  const dx = point.x - obstacle.x;
  const dy = point.y - obstacle.y;
  return Math.abs(dx) < clearance && Math.abs(dy) < clearance && Math.hypot(dx, dy) < clearance;
}

function buildNavGrid(obstacles: readonly Obstacle[], ramps: readonly ChokeRamp[]): Uint8Array {
  const blocked = new Uint8Array(NAV_COLS * NAV_ROWS);
  for (let row = 0; row < NAV_ROWS; row++) {
    for (let col = 0; col < NAV_COLS; col++) {
      const center = {
        x: (col + 0.5) * NAV_CELL_SIZE,
        y: (row + 0.5) * NAV_CELL_SIZE,
      };
      if (ramps.some(ramp => pointInsideRamp(center, ramp))) continue;
      for (const obstacle of obstacles) {
        if (isBlockedByObstacle(center, obstacle, OBSTACLE_NAV_MARGIN)) {
          blocked[row * NAV_COLS + col] = 1;
          break;
        }
      }
    }
  }
  return blocked;
}

export function isPointPassable(map: MapLayout, point: Vec2, radius = 10): boolean {
  if (point.x < radius || point.x > map.width - radius || point.y < radius || point.y > map.height - radius) {
    return false;
  }
  if (map.ramps.some(ramp => pointInsideRamp(point, ramp))) return true;
  for (const obstacle of map.obstacles) {
    if (isBlockedByObstacle(point, obstacle, radius)) return false;
  }
  return true;
}

export function hasClearLine(map: MapLayout, from: Vec2, to: Vec2, radius = 10): boolean {
  const dist = distanceBetween(from, to);
  if (dist < 1) return true;
  const steps = Math.ceil(dist / 12);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const sample = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
    if (!isPointPassable(map, sample, radius)) return false;
  }
  return true;
}

function toCell(map: MapLayout, point: Vec2): number {
  const col = Math.max(0, Math.min(map.navCols - 1, Math.floor(point.x / map.navCellSize)));
  const row = Math.max(0, Math.min(map.navRows - 1, Math.floor(point.y / map.navCellSize)));
  return row * map.navCols + col;
}

function cellCenter(map: MapLayout, idx: number): Vec2 {
  const col = idx % map.navCols;
  const row = Math.floor(idx / map.navCols);
  return {
    x: (col + 0.5) * map.navCellSize,
    y: (row + 0.5) * map.navCellSize,
  };
}

function nearestPassableCell(map: MapLayout, cellIdx: number): number {
  if (!map.blockedCells[cellIdx]) return cellIdx;
  const startCol = cellIdx % map.navCols;
  const startRow = Math.floor(cellIdx / map.navCols);
  let best = cellIdx;
  let bestDist = Infinity;
  for (let r = 1; r <= 6; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const col = startCol + dx;
        const row = startRow + dy;
        if (col < 0 || col >= map.navCols || row < 0 || row >= map.navRows) continue;
        const idx = row * map.navCols + col;
        if (map.blockedCells[idx]) continue;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) {
          bestDist = dist;
          best = idx;
        }
      }
    }
    if (bestDist < Infinity) return best;
  }
  return best;
}

const NEIGHBORS: readonly [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

export function resolvePassableTarget(map: MapLayout, rawGoal: Vec2, radius = 12): Vec2 {
  const clamped = clampToWorld(rawGoal);
  if (isPointPassable(map, clamped, radius)) return clamped;
  const passableCell = nearestPassableCell(map, toCell(map, clamped));
  return cellCenter(map, passableCell);
}

export function findPath(map: MapLayout, from: Vec2, rawGoal: Vec2): Vec2[] {
  const goal = resolvePassableTarget(map, rawGoal);
  if (hasClearLine(map, from, goal, 11)) return [goal];

  const total = map.navCols * map.navRows;
  const startCell = nearestPassableCell(map, toCell(map, from));
  const goalCell = nearestPassableCell(map, toCell(map, goal));
  if (startCell === goalCell) return [goal];

  const gScore = new Float64Array(total).fill(Infinity);
  const fScore = new Float64Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const open: number[] = [startCell];
  const inOpen = new Uint8Array(total);
  inOpen[startCell] = 1;

  const goalCol = goalCell % map.navCols;
  const goalRow = Math.floor(goalCell / map.navCols);
  const heuristic = (idx: number) => Math.hypot((idx % map.navCols) - goalCol, Math.floor(idx / map.navCols) - goalRow);

  gScore[startCell] = 0;
  fScore[startCell] = heuristic(startCell);

  while (open.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      const a = open[i];
      const b = open[bestPos];
      if (fScore[a] < fScore[b] || (fScore[a] === fScore[b] && a < b)) {
        bestPos = i;
      }
    }
    const current = open[bestPos];
    open[bestPos] = open[open.length - 1];
    open.pop();
    inOpen[current] = 0;

    if (current === goalCell) {
      const rawPoints: Vec2[] = [];
      let trace = current;
      while (trace !== -1 && trace !== startCell) {
        rawPoints.push(cellCenter(map, trace));
        trace = cameFrom[trace];
      }
      rawPoints.reverse();
      if (isPointPassable(map, goal, 10)) {
        if (rawPoints.length > 0) rawPoints[rawPoints.length - 1] = goal;
        else rawPoints.push(goal);
      }
      return smoothPath(map, from, rawPoints);
    }

    closed[current] = 1;
    const col = current % map.navCols;
    const row = Math.floor(current / map.navCols);

    for (const [dx, dy, cost] of NEIGHBORS) {
      const nCol = col + dx;
      const nRow = row + dy;
      if (nCol < 0 || nCol >= map.navCols || nRow < 0 || nRow >= map.navRows) continue;
      const neighbor = nRow * map.navCols + nCol;
      if (closed[neighbor] || map.blockedCells[neighbor]) continue;
      if (dx !== 0 && dy !== 0) {
        if (map.blockedCells[row * map.navCols + nCol] || map.blockedCells[nRow * map.navCols + col]) continue;
      }
      const tentative = gScore[current] + cost;
      if (tentative < gScore[neighbor]) {
        cameFrom[neighbor] = current;
        gScore[neighbor] = tentative;
        fScore[neighbor] = tentative + heuristic(neighbor);
        if (!inOpen[neighbor]) {
          inOpen[neighbor] = 1;
          open.push(neighbor);
        }
      }
    }
  }

  return [goal];
}

function smoothPath(map: MapLayout, from: Vec2, points: Vec2[]): Vec2[] {
  if (points.length <= 1) return points;
  const smoothed: Vec2[] = [];
  let anchor = from;
  let index = 0;
  while (index < points.length) {
    let furthest = index;
    for (let next = points.length - 1; next > index; next--) {
      if (hasClearLine(map, anchor, points[next], 11)) {
        furthest = next;
        break;
      }
    }
    smoothed.push(points[furthest]);
    anchor = points[furthest];
    index = furthest + 1;
  }
  return smoothed;
}
