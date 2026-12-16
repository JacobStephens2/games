import { createRandom } from "../kit/seed";

export interface Point {
  x: number;
  z: number;
}

export interface Position extends Point {
  y: number;
}

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export const tileSize = 2;
export const veinHeight = 3.65;
export const veinRadius = 0.85;
export const podHeight = 4;
export const podRadius = 1.35;
const snap = (n: number) => Math.round(n / tileSize) * tileSize;

export function hasFloor(cave: Cavern, x: number, z: number) {
  return cave.floor.has(`${snap(x)},${snap(z)}`);
}

export function neighbors(cave: Cavern, tile: Point) {
  const adjacent: Point[] = [];
  for (const [dx, dz] of [[tileSize, 0], [-tileSize, 0], [0, tileSize], [0, -tileSize]]) {
    const next = cave.floor.get(`${tile.x + dx},${tile.z + dz}`);
    if (next) adjacent.push(next);
  }
  return adjacent;
}

export function createCavern(seed: string) {
  const random = createRandom(seed);
  // Keep the beacon in sight. Space the outer chambers around it, then
  // branch either from the beacon or the previous chamber along the rim.
  const entry = { x: 0, z: 0 };
  const pod = { x: 0, z: random.nextInt(-24, -19) };
  const rooms = [entry, pod];
  const tunnels = [[0, 1]];
  const count = random.nextInt(5, 7);
  for (let i = 1; i <= count; i++) {
    const angle = (i + random.range(-0.1, 0.1)) * 2 * Math.PI / (count + 1);
    const radius = random.range(20, 28);
    rooms.push({ x: Math.round(Math.sin(angle) * radius), z: pod.z + Math.round(Math.cos(angle) * radius) });
    const spoke = i === 1 || i === count || random.nextFloat() < 0.45;
    tunnels.push([spoke ? 1 : i, i + 1]);
  }
  const veins = random.shuffle(rooms.slice(2)).slice(0, 4).map(room => ({ ...room }));
  // Carve once. The mesh, collisions and projectiles all use the same floor.
  const floor = new Map<string, Point>();
  function carve(centerX: number, centerZ: number, radius: number) {
    for (let x = snap(centerX - radius); x <= centerX + radius; x += tileSize) {
      for (let z = snap(centerZ - radius); z <= centerZ + radius; z += tileSize) {
        if (Math.hypot(x - centerX, z - centerZ) <= radius) floor.set(`${x},${z}`, { x, z });
      }
    }
  }
  for (const room of rooms) carve(room.x, room.z, random.range(6.5, 8.5));
  for (const [start, end] of tunnels) {
    const a = rooms[start];
    const b = rooms[end];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z));
    for (let i = 0; i <= steps; i++) {
      carve(a.x + (b.x - a.x) * i / steps, a.z + (b.z - a.z) * i / steps, random.range(2.4, 3.2));
    }
  }
  return { rooms, tunnels, veins, pod, floor };
}

export type Cavern = ReturnType<typeof createCavern>;

/** The generator adds each tunnel from an existing room to one new chamber. */
export function firstVeinRoute(cave: Cavern): Point[] {
  const routes = [[cave.rooms[0]]];
  for (const [parent, child] of cave.tunnels) routes[child] = [...routes[parent], cave.rooms[child]];
  const candidates = routes.filter(route => cave.veins.some(vein => distance(vein, route.at(-1)!) === 0));
  return candidates.sort((a, b) => a.length - b.length)[0];
}

interface Terrain {
  cave: Cavern;
  progress: number[];
}

function onFloor(cave: Cavern, x: number, z: number, radius: number) {
  return hasFloor(cave, x - radius, z - radius) && hasFloor(cave, x + radius, z - radius)
    && hasFloor(cave, x - radius, z + radius) && hasFloor(cave, x + radius, z + radius);
}

function outsideProps({ cave, progress }: Terrain, radius: number, y: number, separation: (p: Point) => number) {
  return (y > podHeight || separation(cave.pod) > podRadius + radius)
    && (y > veinHeight || cave.veins.every((vein, i) => progress[i] === 1 || separation(vein) > veinRadius + radius));
}

export function clear(run: Terrain, x: number, z: number, radius: number, y = 0) {
  return onFloor(run.cave, x, z, radius) && outsideProps(run, radius, y, p => distance({ x, z }, p));
}

export function clearPath(run: Terrain, from: Point, to: Point, radius: number) {
  // A grazing collision can lie between two floor samples. Test the closest
  // point on the entire segment against each solid prop.
  const dx = to.x - from.x, dz = to.z - from.z;
  const lengthSquared = dx * dx + dz * dz;
  if (!lengthSquared) return clear(run, from.x, from.z, radius);
  const unobstructed = outsideProps(run, radius, 0, p => {
    const projection = ((p.x - from.x) * dx + (p.z - from.z) * dz) / lengthSquared;
    const t = Math.max(0, Math.min(1, projection));
    return Math.hypot(from.x + dx * t - p.x, from.z + dz * t - p.z);
  });
  if (!unobstructed) return false;
  const steps = Math.ceil(distance(from, to) / 0.4);
  for (let i = 1; i <= steps; i++) {
    if (!onFloor(run.cave, from.x + dx * i / steps, from.z + dz * i / steps, radius)) return false;
  }
  return true;
}
