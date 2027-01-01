import { audioFeedbackPrompt } from "../kit/audio";
import { mountHud } from "../kit/hud";
import { mountShareCard } from "../kit/share";
import { createStepper, stepsPerSecond } from "../kit/timestep";
import { laptopRequired, touchOnly } from "../kit/touch";
import { mountVote } from "../kit/vote-controls";
import { controls, graphicsInterrupted } from "./controls";
import { instruments } from "./instruments";
import { createRun, stepRun, veinCount, type Run } from "./run";
import { extractionTicks, urgentTicks, weapons } from "./rules";
import { miningHitFor, nextTake, samples, stemFor, takes, type Stem } from "./soundtrack";
import "./style.css";

const menu = document.querySelector<HTMLElement>("#menu")!;
const canvas = document.createElement("canvas");

function notice(text: string) {
  menu.className = "notice";
  document.querySelector("#brief")!.textContent = text;
  document.querySelector<HTMLElement>("#controls")!.hidden = true;
  document.querySelector<HTMLElement>("#back")!.hidden = false;
  document.querySelector<SVGElement>("#cover")!.removeAttribute("hidden");
}

const unsupported = touchOnly() || !canvas.requestPointerLock;
const gl = unsupported ? null : canvas.getContext("webgl2");
if (unsupported) {
  notice(laptopRequired("Deep Vein"));
} else if (!gl) {
  notice("Deep Vein needs WebGL 2. Please try another device or explore more games in the Catalog.");
} else {
  // The device can reset while the renderer chunk is still in flight.
  canvas.addEventListener("webglcontextlost", event => event.preventDefault());
  const { createView } = await import("./view");
  if (gl.isContextLost()) {
    document.querySelector("#message")!.textContent = graphicsInterrupted;
    await new Promise(resolve => canvas.addEventListener("webglcontextrestored", resolve, { once: true }));
  }
  const view = createView(canvas);
  document.body.prepend(canvas);
  const display = document.querySelector<HTMLElement>("#instruments")!;
  const panels = instruments();
  const complete = document.querySelector<HTMLElement>("#complete")!;
  const share = document.querySelector<HTMLElement>("#share")!;
  let run: Run;
  let music: { select(stem: Stem): void } | undefined;
  let advance: ReturnType<typeof createStepper>;
  let previous = 0;
  let frame = 0;
  const input = controls(canvas, playing => {
    menu.hidden = playing;
    display.hidden = !playing;
    if (playing) {
      previous = performance.now();
      frame = requestAnimationFrame(render);
    } else {
      cancelAnimationFrame(frame);
      view.draw(run);
    }
  });
  const hud = mountHud(menu, seed => {
    input.reset();
    run = createRun(seed);
    advance = createStepper(tick);
    view.reset(run, seed);
    panels.chart(run);
    document.querySelector<HTMLElement>("#controls")!.hidden = false;
    complete.hidden = true;
    share.replaceChildren();
    document.querySelector<HTMLElement>("#brief")!.hidden = false;
    view.draw(run);
    // Runs alternate between two soundtracks. Each starts on its Relax Stem and follows the Director.
    music = hud.playMusic(takes[nextTake()], "relax");
  });

  mountVote(document.querySelector<HTMLElement>("#vote")!, { slug: "deep-vein", title: "Deep Vein", feedbackPrompt: audioFeedbackPrompt });
  const cues = hud.loadSamples(samples);

  function tick() {
    if (run.result) return;
    const next = stepRun(run, input.read());
    if (next.weapons[next.weapon].ammo < run.weapons[next.weapon].ammo) {
      const { frequency, seconds, accentFrequency } = weapons[next.weapon].sound;
      void cues.play(next.weapon === "carbine" ? "carbine-shot" : "scattergun-blast", () => {
        void hud.playTone(accentFrequency, 0.045, "square");
        return hud.playTone(frequency, seconds, "sawtooth");
      });
    }
    if (next.hitMarker > run.hitMarker) hud.playTone(next.kills > run.kills ? 940 : 350, 0.07, "triangle");
    for (const pan of next.damagePans) void cues.play("damage-taken", [{ frequency: 93, seconds: 0.15, type: "square" }], { pan });
    if (next.pickup > run.pickup) hud.playTone(730, 0.15);
    if (next.extraction !== null && next.extraction !== run.extraction) {
      const interval = next.extraction <= urgentTicks ? 1 : 5;
      if (next.extraction % (interval * stepsPerSecond) === 0) hud.playTone(560, 0.22, "square");
    }
    if (next.recharge > run.recharge) hud.playTone(480, 0.16, "triangle");
    const mined = next.progress.findIndex((value, i) => value !== run.progress[i]);
    if (mined >= 0) {
      const progress = next.progress[mined];
      if (progress === 1) void cues.play("vein-cracked", [{ frequency: 880, seconds: 0.3 }]);
      else if (progress * 10 % 1 === 0) {
        void cues.play(miningHitFor(progress), [{ frequency: 240 + progress * 220, seconds: 0.08, type: "triangle" }]);
      }
    }
    music?.select(stemFor(next));
    run = next;
  }

  function showCompletedRun(result: NonNullable<Run["result"]>) {
    document.querySelector("#phase")!.textContent = "Run complete";
    document.querySelector<HTMLElement>("#brief")!.hidden = true;
    document.querySelector<HTMLElement>("#controls")!.hidden = true;
    complete.hidden = false;
    complete.querySelector("h2")!.textContent = result;
    const time = run.extraction === null ? "—" : `${((extractionTicks - run.extraction) / stepsPerSecond).toFixed(1)}s`;
    const stats = [
      ["Core Veins", veinCount(run)],
      ["Kills", String(run.kills)],
      ["Extraction time", time],
    ];
    complete.querySelector("dl")!.innerHTML = stats.map(([name, value]) =>
      `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("");
    mountShareCard(share, {
      won: result === "Extracted",
      score: run.kills,
      title: "Deep Vein", seed: hud.currentSeed(), url: location.href,
      metrics: [`Result: ${result}`, ...stats.map(([name, value]) => `${name}: ${value}`)],
    });
  }

  function render(now: number) {
    const elapsed = now - previous;
    advance(elapsed / 1000);
    previous = now;
    if (run.result) {
      input.pause();
      showCompletedRun(run.result);
      return;
    }
    panels.update(run);
    view.draw(run, true, elapsed);
    frame = requestAnimationFrame(render);
  }
  function redraw() {
    view.resize();
    view.draw(run, menu.hidden === true);
  }
  window.addEventListener("resize", redraw);
  // Three.js restores the context first. Re-upload the current Run's scene
  // immediately, even though the animation loop stays paused until Resume.
  canvas.addEventListener("webglcontextrestored", redraw);
}
