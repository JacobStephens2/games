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
  const veins = [
    { x: random.range(2.2, 3.6), z: random.range(-1, 1) },
    ...random.shuffle(rooms.slice(2)).slice(0, 3).map(room => ({ ...room })),
  ];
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

export function clear({ cave, progress }: { cave: Cavern; progress: number[] }, x: number, z: number, radius: number, y = 0) {
  return hasFloor(cave, x - radius, z - radius) && hasFloor(cave, x + radius, z - radius)
    && hasFloor(cave, x - radius, z + radius) && hasFloor(cave, x + radius, z + radius)
    && (y > podHeight || distance({ x, z }, cave.pod) > podRadius + radius)
    && (y > veinHeight || cave.veins.every((vein, i) =>
      progress[i] === 1 || distance({ x, z }, vein) > veinRadius + radius));
}

export function clearPath(run: { cave: Cavern; progress: number[] }, from: Point, to: Point, radius: number) {
  const steps = Math.ceil(distance(from, to) / 0.4);
  for (let i = 1; i <= steps; i++) {
    const x = from.x + (to.x - from.x) * i / steps;
    const z = from.z + (to.z - from.z) * i / steps;
    if (!clear(run, x, z, radius)) return false;
  }
  return true;
}
