import * as THREE from "three";
import { flareLifetime, flareRecharge, reloadTicks, type Run } from "./run";

function pulseCarbine() {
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
  const carbine = pulseCarbine();
  camera.add(carbine);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.025, 1, 6),
    new THREE.MeshBasicMaterial({ color: 0xc0ffff }));
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow, color: 0x1dffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  spark.scale.setScalar(1.5);
  scene.add(beam, spark);

  // Reuse lights as Flares expire to keep the WebGL shader's light count stable.
  const lights = Array.from({ length: Math.ceil(flareLifetime / flareRecharge) }, () => {
    const light = new THREE.PointLight(0xff7538, 0, 16);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: 0xff712d, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    halo.scale.setScalar(3);
    light.add(halo, new THREE.Mesh(new THREE.OctahedronGeometry(0.14),
      new THREE.MeshBasicMaterial({ color: 0xfff7ac })));
    scene.add(light);
    return light;
  });

  return (run: Run, playing: boolean) => {
    lights.forEach((light, i) => {
      const flare = run.flares[i];
      light.children.forEach(child => child.visible = !!flare);
      light.intensity = flare ? 180 * Math.min(1, flare.life / 60) : 0;
      if (flare) light.position.set(flare.x, flare.y, flare.z);
    });
    const dip = Math.sin(Math.PI * run.reload / reloadTicks);
    carbine.visible = playing;
    carbine.rotation.set(run.impact ? 0.06 : 0, 0.15, -0.55 * dip);
    carbine.position.set(0.108, -0.094 - 0.075 * dip, run.impact ? -0.082 : -0.1);
    beam.visible = spark.visible = playing && !!run.impact;
    if (run.impact) {
      const start = carbine.localToWorld(new THREE.Vector3(0, 0, -0.46));
      const end = spark.position.copy(run.impact);
      beam.position.lerpVectors(start, end, 0.5);
      beam.scale.y = start.distanceTo(end);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), start.sub(end).normalize());
    }
  };
}
