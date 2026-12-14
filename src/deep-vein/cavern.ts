import { createRandom } from "../kit/seed";

export interface Point {
  x: number;
  z: number;
}

export const tileSize = 2;
export const veinHeight = 3.65;
export const veinRadius = 0.85;
const snap = (n: number) => Math.round(n / tileSize) * tileSize;

export function hasFloor(cave: Cavern, x: number, z: number) {
  return cave.floor.has(`${snap(x)},${snap(z)}`);
}

export function createCavern(seed: string) {
  const random = createRandom(seed);
  // The entry and beacon frame a straight sightline. Grow the other chambers
  // from this fork, always connecting to an already reachable neighbor.
  const entry = { x: 0, z: 0 };
  const pod = { x: 0, z: -22 };
  const outerRooms = [
    { x: 0, z: -44 },
    ...[-22, 22].flatMap(x => [0, -22, -44].map(z => ({ x, z }))),
  ];
  const rooms = [entry, pod, ...outerRooms];
  const branches = outerRooms.filter(room => room.z === pod.z);
  const tunnels = [entry, ...branches].map(room => [rooms.indexOf(room), rooms.indexOf(pod)]);
  const reached = new Set(tunnels.flat());
  while (reached.size < rooms.length) {
    const exits = [...reached].flatMap(i => rooms.flatMap(({ x, z }, j) =>
      !reached.has(j) && Math.hypot(rooms[i].x - x, rooms[i].z - z) === 22 ? [[i, j]] : []));
    const tunnel = random.pick(exits);
    tunnels.push(tunnel);
    reached.add(tunnel[1]);
  }
  for (const room of outerRooms) {
    room.x += random.nextInt(-3, 3);
    room.z += random.nextInt(-3, 3);
  }
  const veins = [{ x: entry.x + 2.5, z: entry.z }, ...random.shuffle(outerRooms).slice(0, 3).map(({ x, z }) => ({ x, z }))];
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
