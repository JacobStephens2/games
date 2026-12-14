import * as THREE from "three";
import { createRandom } from "../kit/seed";
import { crystals, dropPod, rock } from "./geometry";
import { effects } from "./effects";
import { eyeHeight, type Run } from "./run";

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(0.22, "#ffffff75");
  gradient.addColorStop(0.6, "#ffffff16");
  gradient.addColorStop(1, "#ffffff00");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function buildWorld(run: Run, seed: string, glow: THREE.Texture) {
  const { cave } = run;
  const group = new THREE.Group();
  group.add(rock(cave, seed));
  const pod = dropPod();
  pod.position.set(cave.pod.x, 0, cave.pod.z);
  const beacon = new THREE.PointLight(0xff7324, 85, 11);
  beacon.position.y = 4;
  const signal = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glow, color: 0xff8219, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
  }));
  signal.scale.setScalar(6);
  beacon.add(signal);
  pod.add(beacon);
  group.add(pod);

  const veins = cave.veins.map(({ x, z }, i) => {
    const vein = crystals(seed + i);
    vein.position.set(x, 0, z);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glow, color: 0x00eace, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    halo.scale.setScalar(8);
    halo.position.set(0, 2.2, 0);
    vein.add(halo);
    group.add(vein);
    return vein;
  });
  const dust = new THREE.BufferGeometry();
  const { range } = createRandom(seed + "/dust");
  const points = [];
  for (const { x, z } of cave.floor.values()) {
    for (let i = 0; i < 4; i++) points.push(x + range(-1, 1), range(0, 5), z + range(-1, 1));
  }
  dust.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  group.add(new THREE.Points(dust, new THREE.PointsMaterial({ color: 0x81d5ee, size: 0.015 })));
  return { group, veins };
}

export function createView(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x091a2c);
  scene.fog = new THREE.FogExp2(0x0a213a, 0.058);
  const camera = new THREE.PerspectiveCamera(68, 1, 0.04, 80);
  const lamp = new THREE.SpotLight(0xffefcf, 155, 23, 0.63, 0.85);
  lamp.position.set(0.15, -0.08, 0.1);
  lamp.target.position.z = -5;
  camera.add(lamp, lamp.target);
  const shine = new THREE.PointLight(0x19ffee, 95, 9);
  scene.add(camera, shine, new THREE.HemisphereLight(0x94cfff, 0x8b83c1, 0.85));
  const glow = glowTexture();
  const updateEffects = effects(scene, camera, glow);
  let world: ReturnType<typeof buildWorld>;

  function reset(run: Run, seed: string) {
    if (world) {
      scene.remove(world.group);
      world.group.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
    }
    world = buildWorld(run, seed, glow);
    scene.add(world.group);
  }

  function resize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(innerWidth, innerHeight, false);
  }
  resize();

  // On slow GPUs lower the 3D resolution after several missed frames. Keep
  // the briefing and the DOM instruments at native resolution.
  let slowFrames = 0;
  let scale = 1;
  function draw(run: Run, playing = false, elapsed = 0) {
    const { player, progress } = run;
    slowFrames = elapsed > 40 ? slowFrames + 1 : 0;
    if (slowFrames === 4) {
      scale = Math.max(0.5, scale * 0.7);
      slowFrames = 0;
    }
    const ratio = Math.min(devicePixelRatio, 1.5) * (playing ? scale : 1);
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    camera.position.set(player.x, eyeHeight, player.z);
    camera.rotation.set(player.pitch, -player.yaw, 0, "YXZ");
    updateEffects(run, playing);
    let nearest = Infinity;
    shine.visible = false;
    world.veins.forEach((vein, i) => {
      vein.visible = progress[i] < 1;
      const distance = camera.position.distanceTo(vein.position);
      if (vein.visible && distance < nearest) {
        nearest = distance;
        shine.visible = true;
        shine.position.copy(vein.position).y = 1.8;
      }
    });
    renderer.render(scene, camera);
  }
  return { draw, reset, resize };
}
