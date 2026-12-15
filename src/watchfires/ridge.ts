import { createRandom } from "../kit/seed";

export interface Hex {
  id: number;
  q: number;
  r: number;
  neighbors: number[];
}

export function distance(a: Hex, b: Hex) {
  const q = a.q - b.q;
  const r = a.r - b.r;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}

export function createRidge(seed: string) {
  const random = createRandom(seed);
  const hexes: Hex[] = [];
  for (let q = -3; q <= 3; q++) {
    for (let r = -3; r <= 3; r++) {
      if (Math.abs(q + r) <= 3) hexes.push({ id: hexes.length, q, r, neighbors: [] });
    }
  }
  for (const hex of hexes) {
    hex.neighbors = hexes.filter(other => distance(hex, other) === 1).map(other => other.id);
  }

  // Axial coordinates in this order put opposite hexes at opposite indices.
  const opposite = (id: number) => hexes.length - 1 - id;
  const center = hexes[(hexes.length - 1) / 2];
  const hill = random.pick(center.neighbors);
  const west = random.shuffle([0, 1, 2, 3]).slice(0, 3);
  return { hexes, hills: [center.id, hill, opposite(hill)], candidates: [west, west.map(opposite)] };
}
