import * as THREE from "./three";
import { mountHud } from "../kit/hud";
import { createRandom } from "../kit/seed";
import { isRemix } from "../kit/remix";
import { mountVote } from "../kit/vote-controls";
import { mountShareCard } from "../kit/share";
import "./catalog.css";

declare function startCopperVale(
  three: typeof THREE, runSeed: string, numericSeed: number, remix: boolean, muted: boolean,
  onResult: (west: number, east: number, rival: string) => void,
): void;
declare const sound: { mute(value: boolean): void };

const controls = document.getElementById("catalogControls")!;
const hud = mountHud(controls, seed => {
  const numericSeed = createRandom(seed).nextInt(1, 0x7fffffff);
  startCopperVale(THREE, seed, numericSeed, isRemix(seed), hud.isMuted(), (west, east, rival) => {
    const container = document.getElementById("share")!;
    container.replaceChildren();
    mountShareCard(container, {
      title: "Copper Vale", seed, url: location.href, won: west > east, score: west,
      metrics: [`West ${west} · East ${east} · ${rival}`],
    });
  });
});
// Keep the game's separate music and effects levels beneath the shared master mute.
controls.addEventListener("click", () => sound.mute(hud.isMuted()));
mountVote(document.getElementById("vote")!, { slug: "copper-vale", title: "Copper Vale" });
