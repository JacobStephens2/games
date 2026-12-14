import * as THREE from "three";
import { distance } from "./cavern";
import { glowSprite } from "./effects";
import { Facets } from "./geometry";
import { bodies, type Body } from "./rules";
import type { Run } from "./run";

type Vertex = [number, number, number];

// Each creature faces +Z. Model in units of its hit radius and height.
// Each tapered limb or plate shares the same flat-shaded body mesh.
function creature({ height, radius }: Body, accent: number, shape: "claws" | "sacs" | "armor") {
  const facets = new Facets();
  const shell = 0x352143;
  function plate([x, y, z]: Vertex, w: number, h: number, d: number, color: number, lean = 0) {
    const top: Vertex = [x + lean, y + h, z];
    const bottom: Vertex = [x - lean, y - h, z];
    const ring: Vertex[] = [[x + w, y, z], [x, y, z + d], [x - w, y, z], [x, y, z - d]];
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      facets.add(a, top, b, color);
      facets.add(a, b, bottom, color, color, shell);
    });
  }

  const armored = shape === "armor";
  const spitter = shape === "sacs";
  const face = spitter ? 0.66 : 0.58;
  plate([0, 0.48, 0], 1, 0.4, 1, shell);
  plate([0, face, 0.52], 0.95, 0.26, 0.66, accent);
  for (const s of [-1, 1]) {
    // Knee, claw, mask and luminous eyes
    for (const z of [-0.44, 0.36]) {
      plate([s * 0.72, 0.37, z], 0.26, 0.2, 0.23, accent, -s * 0.47);
      plate([s * 1.14, 0.24, z], armored ? 0.36 : 0.17, 0.25, 0.19, shell, s * 0.06);
    }
    plate([s * 0.31, face, 0.94], 0.44, 0.15, 0.21, shell);
    plate([s * 0.3, face, 1.1], 0.24, 0.06, 0.1, 0xfff986, s * 0.15);
    if (armored) {
      plate([s * 0.86, 0.62, 0], 0.76, 0.36, 0.84, 0x8751ea, s * 0.28);
      plate([s * 0.79, 0.66, 0.73], 0.23, 0.34, 0.28, 0xffd084, s * 0.37);
    } else if (spitter) {
      plate([s * 0.56, 0.8, -0.24], 0.44, 0.22, 0.52, accent, s * 0.18);
    } else {
      plate([s * 0.57, 0.78, 0], 0.24, 0.23, 0.55, accent, s * 0.27);
      plate([s * 0.53, 0.42, 0.92], 0.17, 0.16, 0.24, 0xffcc82, s * 0.18);
    }
  }
  if (spitter) plate([0, 0.42, 0.9], 0.57, 0.2, 0.52, accent);
  const mesh = facets.mesh(true);
  mesh.geometry.scale(radius, height, radius);
  return mesh;
}

export function swarmView(scene: THREE.Scene, glow: THREE.Texture) {
  const models = {
    Runner: { mesh: creature(bodies.Runner, 0xff4734, "claws"), swayRate: 0.31 },
    Spitter: { mesh: creature(bodies.Spitter, 0x9aff36, "sacs"), swayRate: 0.13 },
    Charger: { mesh: creature(bodies.Charger, 0xb682ff, "armor"), swayRate: 0.13 },
  };
  const flash = new THREE.MeshBasicMaterial({ color: 0xfff7dc });
  const warning = new THREE.MeshBasicMaterial({ color: 0xff7140 });
  const acid = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18), new THREE.MeshBasicMaterial({ color: 0xecff85 }));
  acid.add(glowSprite(glow, 0xaaff00, 1.8));
  const shards = new THREE.Group();
  for (const side of [-1, 1]) {
    const color = side === 1 ? 0x51ffff : 0xffb238;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.19), new THREE.MeshBasicMaterial({ color }));
    shard.position.x = side * 0.22;
    shard.rotation.z = -side * 0.3;
    shard.scale.y = 1.8;
    shard.add(glowSprite(glow, color, 1.5));
    shards.add(shard);
  }

  // Reuse the high-water mark across waves and replays.
  const actors: THREE.Mesh[] = [];
  const shots: THREE.Mesh[] = [];
  const drops: THREE.Group[] = [];
  function reuse<T extends THREE.Object3D>(pool: T[], i: number, template: T) {
    if (!pool[i]) {
      pool[i] = template.clone();
      scene.add(pool[i]);
    }
    pool[i].visible = true;
    return pool[i];
  }
  return (run: Run, playing: boolean) => {
    for (const pool of [actors, shots, drops]) for (const item of pool) item.visible = false;
    run.enemies.forEach((enemy, i) => {
      const { mesh, swayRate } = models[enemy.kind];
      const actor = reuse(actors, i, mesh);
      actor.visible = playing || distance(enemy, run.player) > 3;
      actor.geometry = mesh.geometry;
      actor.material = enemy.flash ? flash : enemy.chargeTarget && enemy.cooldown % 12 < 6 ? warning : mesh.material;
      const target = enemy.chargeTarget ?? enemy.path[0] ?? run.player;
      const sway = Math.sin(run.ticks * swayRate + i);
      actor.position.set(enemy.x, 0.06 * Math.abs(sway), enemy.z);
      actor.rotation.set(enemy.chargeTarget ? 0.2 : 0, Math.atan2(target.x - enemy.x, target.z - enemy.z), sway * 0.05, "YXZ");
    });
    run.acid.forEach(({ x, z }, i) => reuse(shots, i, acid).position.set(x, 1.4, z));
    run.shards.forEach(({ x, z }, i) => {
      const pair = reuse(drops, i, shards);
      pair.position.set(x, 0.64 + 0.09 * Math.sin(run.ticks / 10), z);
      pair.rotation.y = run.ticks / 50;
    });
  };
}
