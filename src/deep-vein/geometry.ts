import * as THREE from "three";
import { createRandom } from "../kit/seed";
import { type Cavern, hasFloor, tileSize, veinHeight, veinRadius, podHeight, podRadius } from "./cavern";

type Vertex = [number, number, number];

// Batch the unshared faces into one flat-shaded draw per material.
export class Facets {
  private positions: number[] = [];
  private colors: number[] = [];

  add(a: Vertex, b: Vertex, c: Vertex, first: number, second = first, third = first) {
    this.positions.push(...a, ...b, ...c);
    for (const tint of [first, second, third]) this.colors.push(...new THREE.Color(tint).toArray());
  }

  mesh(lit: boolean) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    const options = { vertexColors: true, side: THREE.DoubleSide };
    if (!lit) return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial(options));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial(options));
  }
}

const slate = [0x354667, 0x304766, 0x546283, 0x475276, 0x2e3b5f, 0x354368];

export function rock(cave: Cavern, seed: string) {
  const { range, pick } = createRandom(seed + "/rock");
  const facets = new Facets();
  const shade = () => pick(slate);

  function rubble(x: number, z: number, size: number) {
    const peak: Vertex = [x, size * range(0.3, 0.85), z];
    const base = (a: number): Vertex => [x + size * Math.sin(a), -0.1, z + size * Math.cos(a)];
    for (let i = 0; i < 5; i++) {
      facets.add(base(i * Math.PI * 0.4), base((i + 1) * Math.PI * 0.4), peak, shade());
    }
  }

  const half = tileSize / 2;
  for (const { x, z } of cave.floor.values()) {
    const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
    const ground: Vertex = [x + range(-0.6, 0.6), range(-0.1, 0.06), z + range(-0.6, 0.6)];
    const roof: Vertex = [x, range(4.7, 6), z];
    corners.forEach(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % 4];
      const a: Vertex = [x + ax, 0, z + az];
      const b: Vertex = [x + bx, 0, z + bz];
      const c: Vertex = [x + bx, 5, z + bz];
      const d: Vertex = [x + ax, 5, z + az];
      facets.add(a, b, ground, shade());
      facets.add(d, c, roof, shade());
      const dx = (ax + bx) / 2;
      const dz = (az + bz) / 2;
      if (hasFloor(cave, x + 2 * dx, z + 2 * dz)) return;

      const ledge: Vertex = [x + dx * 0.75, range(0.6, 2.3), z + dz * 0.75];
      // Keep even the innermost wall facets within 0.4 of the tile edge,
      // leaving clearance for the camera's near plane at the collision limit.
      const lip: Vertex = [x + dx * range(0.6, 1.5), range(3, 4.2), z + dz * range(0.6, 1.5)];
      facets.add(a, b, ledge, shade());
      facets.add(a, d, ledge, shade());
      facets.add(b, c, ledge, shade());
      facets.add(ledge, c, lip, shade());
      facets.add(ledge, d, lip, shade());
      facets.add(d, c, lip, shade());
      rubble(x + dx, z + dz, range(0.5, 1.25));
    });
    if (range(0, 1) < 0.6) rubble(x + range(-1, 1), z + range(-1, 1), range(0.18, 0.45));
  }
  for (const { x, z } of cave.veins) {
    for (let i = 0; i < 20; i++) {
      rubble(x + Math.cos(i) * 0.8, z + Math.sin(i) * 0.8, range(0.35, 0.85));
    }
  }
  return facets.mesh(true);
}

export function crystals(seed: string) {
  const { range } = createRandom(seed + "/crystals");
  const facets = new Facets();
  const faces = [0x1afbea, 0x05aecc, 0x097fb0, 0x53fff3, 0x02caca, 0xaafff8];
  function shard(angle: number, offset: number, width: number, height: number, lean: number) {
    const vertex = (index: number, y: number, radius: number): Vertex => {
      const distance = offset + lean * y;
      const spin = index * Math.PI / 3 + angle;
      return [
        distance * Math.cos(angle) + radius * Math.cos(spin),
        y * height,
        distance * Math.sin(angle) + radius * Math.sin(spin),
      ];
    };
    const tip = vertex(0, 1, 0);
    for (let i = 0; i < 6; i++) {
      const a = vertex(i, 0, width * 0.8);
      const b = vertex(i + 1, 0, width * 0.8);
      const c = vertex(i + 1, 0.8, width);
      const d = vertex(i, 0.8, width);
      const color = faces[i];
      facets.add(a, b, c, 0x082853, 0x044969, color);
      facets.add(a, c, d, 0x093959, color, color);
      facets.add(d, c, tip, color, 0xabfff9, 0xf9ffff);
    }
  }
  shard(-0.5, 0, 0.48, veinHeight, 0.28);
  for (let i = 0; i < 8; i++) {
    shard(i * Math.PI / 4, 0.35, range(0.2, 0.35), range(1.25, 2.9), range(0.55, 1));
  }
  for (let i = 0; i < 24; i++) shard(i, veinRadius - 0.1, 0.14, range(0.4, 1.2), range(0.15, 0.6));
  return facets.mesh(false);
}

export function dropPod() {
  const pod = new THREE.Group();
  for (const [y, radius, height, color] of [
    [0.25, podRadius, 0.5, 0xbb5825], [1.7, podRadius - 0.1, 2.5, 0x293850], [2.8, podRadius - 0.09, 0.3, 0xffc34e],
    [3.1, podRadius, 0.4, 0xc3612c], [podHeight - 0.35, 0.24, 0.7, 0xffeb94],
  ]) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 8),
      new THREE.MeshBasicMaterial({ color }));
    drum.position.y = y;
    pod.add(drum);
  }
  for (let i = 0; i < 8; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.7, 0.25),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0x643b32 : 0xff9936 }));
    rib.rotation.y = i * Math.PI / 4;
    rib.position.y = 1.75;
    rib.translateZ(podRadius - 0.125);
    pod.add(rib);
  }
  return pod;
}
