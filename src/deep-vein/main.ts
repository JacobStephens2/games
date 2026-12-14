import { mountHud } from "../kit/hud";
import { createStepper } from "../kit/timestep";
import { controls, graphicsInterrupted } from "./controls";
import { instruments } from "./instruments";
import { createRun, isComplete, stepRun, type Run } from "./run";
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
    document.querySelector<HTMLElement>("#complete")!.hidden = true;
    document.querySelector<HTMLElement>("#brief")!.hidden = false;
    view.draw(run);
  });

  function tick(dt: number) {
    const next = stepRun(run, input.read(), dt);
    if (next.ammo < run.ammo) hud.playTone(145, 0.09, "sawtooth");
    if (next.recharge > run.recharge) hud.playTone(480, 0.16, "triangle");
    const mined = next.progress.findIndex((value, i) => value !== run.progress[i]);
    if (mined >= 0) {
      const progress = next.progress[mined];
      if (progress === 1) hud.playTone(880, 0.3);
      else if (progress * 10 % 1 === 0) hud.playTone(240 + progress * 220, 0.08, "triangle");
    }
    run = next;
  }

  function render(now: number) {
    const elapsed = now - previous;
    advance(elapsed / 1000);
    previous = now;
    if (isComplete(run)) {
      input.pause();
      document.querySelector("#phase")!.textContent = "Run complete";
      document.querySelector<HTMLElement>("#brief")!.hidden = true;
      document.querySelector<HTMLElement>("#controls")!.hidden = true;
      document.querySelector<HTMLElement>("#complete")!.hidden = false;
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
