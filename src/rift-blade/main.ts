import { mountHud } from "../kit/hud";
import { createStepper } from "../kit/timestep";
import { bindControls } from "./controls";
import { createRenderer } from "./render";
import { dashing, parrying, slainRivals, startRun, step, type BladePhase, type Run } from "./simulation";
import "./style.css";

const canvas = document.querySelector("canvas")!;
const result = document.querySelector("dialog")!;
const rivals = document.querySelector<HTMLOutputElement>('[aria-label="Rivals"]')!;
const blade = document.querySelector<HTMLOutputElement>('[aria-label="Blade"]')!;
const dash = document.querySelector<HTMLOutputElement>('[aria-label="Dash"]')!;
const throwLabel = document.querySelector<HTMLElement>("#throw span")!;
const tip = document.querySelector<HTMLElement>("#tip span")!;
const controls = bindControls(canvas);
const draw = createRenderer(canvas);
const flight: Record<BladePhase, string> = { out: "Flying", stuck: "Stuck", return: "Returning" };

let run: Run;
let advance: (seconds: number) => void;
let playing = false;
let lastFrame = 0;
const hud = mountHud(document.querySelector("header")!, seed => {
  result.close();
  controls.reset();
  run = startRun(seed);
  playing = false;
  lastFrame = performance.now();
  advance = createStepper(tick);
  showStatus();
});
hud.mountReplayControls(result);
result.addEventListener("cancel", event => event.preventDefault());

function showStatus() {
  const phase = run.blade?.phase;
  const charge = parrying(run) ? "Parry" : dashing(run) ? "Slice" :
    run.cooldown ? Math.ceil(run.cooldown / 6) / 10 + "s" : "Ready";
  const state = phase ? flight[phase] : "Ready";
  if (blade.value !== state) {
    blade.value = state;
    throwLabel.textContent = phase ? "Recall" : "Throw";
  }
  if (dash.value !== charge) dash.value = charge;
  if (rivals.value !== String(run.rivals.length)) rivals.value = String(run.rivals.length);
  if (!playing) tip.textContent = "Move or throw to start.";
}

function tick() {
  if (run.outcome) return;
  const input = controls.read(run.player);
  if (!playing) {
    if (!input.blade && !input.dash && !input.move) return;
    playing = true;
    tip.textContent = "One hit is lethal.";
  }
  const previous = run;
  run = step(previous, input);
  if (slainRivals(previous, run).length) hud.playTone(880, 0.12, "triangle");
  else if (input.blade) hud.playTone(previous.blade ? 580 : 430, 0.08, "triangle");
  else if (run.cooldown > previous.cooldown) hud.playTone(160, 0.1, "triangle");
  showStatus();
  if (run.outcome) {
    const won = run.outcome === "victory";
    hud.playTone(won ? 660 : 90, 0.45, "triangle");
    result.querySelector("h2")!.textContent = won ? "Victory" : "Defeat";
    result.querySelector("p")!.textContent = won ? "All rivals cleared." : "A rival blade caught you.";
    result.showModal();
  }
}

function frame(now: number) {
  advance((now - lastFrame) / 1000);
  lastFrame = now;
  draw(run, now, playing, controls.aim(run.player));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
