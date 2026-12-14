import { mountHud } from "../kit/hud";
import { mountShareCard } from "../kit/share";
import { createStepper } from "../kit/timestep";
import { controls, graphicsInterrupted } from "./controls";
import { instruments } from "./instruments";
import { createRun, stepRun, veinCount, type Run } from "./run";
import { extractionTicks, ticksPerSecond, urgentTicks } from "./rules";
import "./style.css";

const menu = document.querySelector<HTMLElement>("#menu")!;
const canvas = document.createElement("canvas");
const touchOnly = navigator.maxTouchPoints > 0 && !matchMedia("(any-pointer: fine)").matches;

function notice(text: string) {
  menu.className = "notice";
  document.querySelector("#brief")!.textContent = text;
  document.querySelector<HTMLElement>("#controls")!.hidden = true;
  document.querySelector<HTMLElement>("#back")!.hidden = false;
  document.querySelector<SVGElement>("#cover")!.removeAttribute("hidden");
}

const unsupported = touchOnly || !canvas.requestPointerLock;
const gl = unsupported ? null : canvas.getContext("webgl2");
if (unsupported) {
  notice("Deep Vein requires a laptop and mouse. Visit the Catalog to find games you can play on your phone.");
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
  });

  function tick() {
    const next = stepRun(run, input.read());
    if (next.weapons[next.weapon].ammo < run.weapons[next.weapon].ammo) {
      const scatter = next.weapon === "scattergun";
      hud.playTone(scatter ? 75 : 145, scatter ? 0.18 : 0.09, "sawtooth");
      hud.playTone(scatter ? 190 : 610, 0.045, "square");
    }
    if (next.hitstop > run.hitstop) hud.playTone(next.kills > run.kills ? 940 : 350, 0.07, "triangle");
    if (next.damageFlash > run.damageFlash) hud.playTone(93, 0.15, "square");
    if (next.pickup > run.pickup) hud.playTone(730, 0.15);
    if (next.extraction !== null && next.extraction !== run.extraction) {
      const interval = next.extraction <= urgentTicks ? 1 : 5;
      if (next.extraction % (interval * ticksPerSecond) === 0) hud.playTone(560, 0.22, "square");
    }
    if (next.recharge > run.recharge) hud.playTone(480, 0.16, "triangle");
    const mined = next.progress.findIndex((value, i) => value !== run.progress[i]);
    if (mined >= 0) {
      const progress = next.progress[mined];
      if (progress === 1) hud.playTone(880, 0.3);
      else if (progress * 10 % 1 === 0) hud.playTone(240 + progress * 220, 0.08, "triangle");
    }
    run = next;
  }

  function showCompletedRun(result: NonNullable<Run["result"]>) {
    document.querySelector("#phase")!.textContent = "Run complete";
    document.querySelector<HTMLElement>("#brief")!.hidden = true;
    document.querySelector<HTMLElement>("#controls")!.hidden = true;
    complete.hidden = false;
    complete.querySelector("h2")!.textContent = result;
    const time = run.extraction === null ? "—" : `${((extractionTicks - run.extraction) / ticksPerSecond).toFixed(1)}s`;
    const stats = [
      ["Core Veins", veinCount(run)],
      ["Kills", String(run.kills)],
      ["Extraction time", time],
    ];
    complete.querySelector("dl")!.innerHTML = stats.map(([name, value]) =>
      `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("");
    mountShareCard(share, {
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
