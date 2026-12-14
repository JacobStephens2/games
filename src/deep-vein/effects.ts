import * as THREE from "three";
import { stepsPerSecond } from "../kit/timestep";
import { flareLifetime, flareRecharge, type Run } from "./run";
import { reloadTicks, weaponOrder } from "./rules";

export function glowSprite(map: THREE.Texture, color: number, size: number) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  sprite.scale.setScalar(size);
  return sprite;
}

function weaponModel(scatter: boolean) {
  const body = new THREE.Group();
  const dark = 0x131e31, metal = 0x38516b, amber = 0xff9e28, plasma = 0x6affff;
  function casing(z: number, radius: number, length: number, color: number) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 8),
      new THREE.MeshBasicMaterial({ color }));
    ring.rotation.x = Math.PI / 2;
    ring.position.z = z;
    body.add(ring);
  }
  function panel(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color }));
    part.position.set(x, y, z);
    body.add(part);
  }
  if (scatter) {
    const shell = 0x86404d, charge = 0xffbf55;
    panel(0, -0.02, -0.17, 0.27, 0.15, 0.32, dark);
    for (const side of [-1, 1]) {
      const x = side * 0.067;
      panel(x, 0.018, -0.31, 0.126, 0.12, 0.29, shell);
      panel(x, 0.082, -0.32, 0.082, 0.01, 0.22, metal);
      panel(x, 0.089, -0.32, 0.02, 0.01, 0.18, charge);
      panel(x, 0.018, -0.44, 0.132, 0.135, 0.065, dark);
      panel(side * 0.137, 0, -0.18, 0.02, 0.088, 0.17, amber);
    }
    panel(0, 0.084, -0.12, 0.22, 0.057, 0.14, shell);
    for (let i = -2; i <= 2; i++) panel(i * 0.036, 0.114, -0.13, 0.02, 0.008, 0.048, charge);
    body.scale.setScalar(0.38);
    return body;
  }
  casing(-0.18, 0.072, 0.2, dark);
  casing(-0.24, 0.078, 0.055, metal);
  casing(-0.31, 0.062, 0.13, plasma);
  casing(-0.4, 0.074, 0.08, amber);
  casing(-0.44, 0.06, 0.04, dark);
  for (const side of [-1, 1]) {
    panel(side * 0.064, 0, -0.29, 0.018, 0.046, 0.17, dark);
    panel(side * 0.057, -0.02, -0.1, 0.035, 0.088, 0.23, amber);
  }
  panel(0, 0.064, -0.13, 0.074, 0.025, 0.22, metal);
  panel(0, 0.079, -0.13, 0.056, 0.012, 0.185, dark);
  for (let i = 0; i < 4; i++) panel(0, 0.087, -0.18 + i * 0.035, 0.035, 0.006, 0.014, plasma);
  body.scale.setScalar(0.49);
  return body;
}

export function effects(scene: THREE.Scene, camera: THREE.Camera, glow: THREE.Texture) {
  const models = {
    carbine: {
      mesh: weaponModel(false), x: 0.108, y: -0.094, kick: 0.012, beamColor: 0xc0ffff, sparkColor: 0x1dffff,
    },
    scattergun: {
      mesh: weaponModel(true), x: 0.125, y: -0.114, kick: 0.03, beamColor: 0xffb24e, sparkColor: 0xff9a1a,
    },
  };
  for (const weapon of weaponOrder) camera.add(models[weapon].mesh);
  function createTrail() {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.018, 1, 6),
      new THREE.MeshBasicMaterial());
    const spark = glowSprite(glow, 0xffffff, 1.4);
    scene.add(beam, spark);
    return { beam, spark };
  }
  const trails: ReturnType<typeof createTrail>[] = [];

  // Reuse lights as Flares expire to keep the WebGL shader's light count stable.
  const lights = Array.from({ length: Math.ceil(flareLifetime / flareRecharge) }, () => {
    const light = new THREE.PointLight(0xff7538, 0, 16);
    const halo = glowSprite(glow, 0xff712d, 3);
    light.add(halo, new THREE.Mesh(new THREE.OctahedronGeometry(0.14),
      new THREE.MeshBasicMaterial({ color: 0xfff7ac })));
    scene.add(light);
    return light;
  });

  return (run: Run, playing: boolean) => {
    lights.forEach((light, i) => {
      const flare = run.flares[i];
      light.children.forEach(child => child.visible = !!flare);
      light.intensity = flare ? 180 * Math.min(1, flare.life / stepsPerSecond) : 0;
      if (flare) light.position.set(flare.x, flare.y, flare.z);
    });
    const dip = Math.sin(Math.PI * run.reload / reloadTicks);
    for (const weapon of weaponOrder) models[weapon].mesh.visible = playing && weapon === run.weapon;
    const active = models[run.weapon];
    const kick = run.flash * active.kick;
    active.mesh.rotation.set(kick, 0.15, -0.55 * dip);
    active.mesh.position.set(active.x, active.y - 0.075 * dip, -0.1 + kick * 0.23);
    while (trails.length < run.impacts.length) trails.push(createTrail());
    trails.forEach(({ beam, spark }, i) => {
      beam.visible = spark.visible = playing && !!run.impacts[i];
      if (!beam.visible) return;
      beam.material.color.setHex(active.beamColor);
      spark.material.color.setHex(active.sparkColor);
      const start = active.mesh.localToWorld(new THREE.Vector3(0, 0, -0.46));
      const end = spark.position.copy(run.impacts[i]);
      beam.position.lerpVectors(start, end, 0.5);
      beam.scale.y = start.distanceTo(end);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), start.sub(end).normalize());
    });
  };
}
