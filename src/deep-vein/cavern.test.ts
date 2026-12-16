import { expect, test } from "vitest";
import { createCavern, firstVeinRoute, hasFloor } from "./cavern";

test("the Seed moves Core Veins among chambers and changes the number of chambers", () => {
  const caves = Array.from({ length: 12 }, (_, i) => createCavern(String(i)));
  expect(new Set(caves.map(c => c.veins[0].x)).size).toBeGreaterThan(1);
  expect(new Set(caves.map(c => c.rooms.length)).size).toBeGreaterThan(1);
});

test("the entry Core Vein is not always next to the entry across Seeds", () => {
  const caves = Array.from({ length: 30 }, (_, i) => createCavern(String(i)));
  const far = caves.filter(c => Math.hypot(c.veins[0].x, c.veins[0].z) > 6);
  expect(far.length).toBeGreaterThan(0);
});

test("a Seed reproduces a branching cavern, four distinct Core Veins and a separate Drop Pod", () => {
  const cave = createCavern("quartz");
  expect(createCavern("quartz")).toEqual(cave);
  const other = createCavern("slate");
  expect(other.tunnels).not.toEqual(cave.tunnels);
  expect(other.veins).not.toEqual(cave.veins);

  const exits = cave.rooms.map((_, i) => cave.tunnels.filter(pair => pair.includes(i)).length);
  expect(Math.max(...exits)).toBeGreaterThanOrEqual(3);
  expect(cave.veins).toHaveLength(4);
  expect(new Set([...cave.veins, cave.pod].map(p => `${p.x},${p.z}`)).size).toBe(5);
  expect(new Set([...cave.rooms, ...cave.veins.slice(1)]).size).toBe(cave.rooms.length + 3);
});

test("the entry has an unbroken walkable route to every chamber across Seeds", () => {
  for (let seed = 0; seed < 30; seed++) {
    const cave = createCavern(String(seed));
    const reached = new Set<string>();
    const queue = [{ x: 0, z: 5 }];
    for (const { x, z } of queue) {
      const key = `${x},${z}`;
      if (reached.has(key) || !hasFloor(cave, x, z)) continue;
      reached.add(key);
      queue.push({ x: x + 1, z }, { x: x - 1, z }, { x, z: z + 1 }, { x, z: z - 1 });
    }
    for (const room of cave.rooms) expect(reached.has(`${room.x},${room.z}`)).toBe(true);
  }
});

test("the opening guide always follows connected tunnels to a vein", () => {
  for (let i = 0; i < 31; i++) {
    const cave = createCavern("route-" + i);
    const path = firstVeinRoute(cave);
    expect(path[0]).toEqual(cave.rooms[0]);
    expect(cave.veins).toContainEqual(path.at(-1));
    path.slice(1).forEach((room, index) => {
      expect(cave.tunnels).toContainEqual([cave.rooms.indexOf(path[index]), cave.rooms.indexOf(room)]);
    });
  }
});
