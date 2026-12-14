import { mountHud } from "../kit/hud";
import { createStepper } from "../kit/timestep";
import { mountVote } from "../kit/vote-controls";
import { bindControls } from "./controls";
import { relicBadges, showDraft, showScorecard } from "./dialogs";
import { createRenderer } from "./render";
import {
  chooseRelic, cooldownSeconds, dashing, parrying, roundClock, rounds, startRun, step,
  type BladePhase, type RoundPhase, type Run,
} from "./simulation";
import "./style.css";

const canvas = document.querySelector("canvas")!;
const result = document.querySelector<HTMLDialogElement>("#scorecard")!;
const draft = document.querySelector<HTMLDialogElement>("#draft")!;
const round = document.querySelector<HTMLOutputElement>('[aria-label="Round"]')!;
const progress = document.querySelector<HTMLElement>("#progress")!;
const clock = document.querySelector<HTMLElement>("#clock")!;
const equipped = document.querySelector<HTMLElement>("#loadout")!;
const rivals = document.querySelector<HTMLOutputElement>('[aria-label="Rivals"]')!;
const blade = document.querySelector<HTMLOutputElement>('[aria-label="Blade"]')!;
const dash = document.querySelector<HTMLOutputElement>('[aria-label="Dash"]')!;
const throwLabel = document.querySelector<HTMLElement>("#throw span")!;
const tip = document.querySelector<HTMLElement>("#tip span")!;
const controls = bindControls(canvas);
const { draw, effects } = createRenderer(canvas);
const flight: Record<BladePhase, string> = { out: "Flying", stuck: "Stuck", return: "Returning" };
const clockLabels: Record<RoundPhase, string> = {
  waves: "Waves", nextWave: "Next wave", hold: "Hold", warning: "Ring in", overtime: "Overtime", cleared: "Cleared",
};

let run: Run;
let advance: (seconds: number) => void;
let playing = false;
let lastFrame = 0;
const impactTicks = 3;
let hitstop = 0;
const hud = mountHud(document.querySelector("header")!, seed => {
  result.close();
  beginRound(startRun(seed));
});
hud.mountReplayControls(result.querySelector("#restart")!);
mountVote(result.querySelector("#vote")!, { slug: "rift-blade", title: "Rift Blade" });
for (const dialog of [draft, result]) dialog.addEventListener("cancel", event => event.preventDefault());

function beginRound(next: Run) {
  controls.reset();
  effects.reset();
  run = next;
  playing = false;
  hitstop = 0;
  lastFrame = performance.now();
  advance = createStepper(tick);
  round.value = `${run.round} / ${rounds}`;
  progress.replaceChildren(...Array.from({ length: rounds }, (_, i) => {
    const bar = document.createElement("i");
    if (i < run.round) bar.className = "lit";
    return bar;
  }));
  equipped.replaceChildren(relicBadges(run) ?? "");
  showStatus();
}

function showStatus() {
  const timer = roundClock(run);
  const time = clockLabels[timer.phase] + (timer.seconds ? ` ${timer.seconds}s` : "");
  if (clock.textContent !== time) clock.textContent = time;
  const phase = run.blades[0]?.phase;
  const charge = parrying(run) ? "Parry" : dashing(run) ? "Slice" :
    run.cooldown ? cooldownSeconds(run) + "s" : "Ready";
  const state = phase ? flight[phase] : "Ready";
  if (blade.value !== state) {
    blade.value = state;
    throwLabel.textContent = phase ? "Recall" : "Throw";
  }
  if (dash.value !== charge) dash.value = charge;
  if (rivals.value !== String(run.rivals.length)) rivals.value = String(run.rivals.length);
  const hint = !playing ? "Move or throw to start." :
    run.shields ? `Shields ×${run.shields}` : "One hit is lethal.";
  if (tip.textContent !== hint) tip.textContent = hint;
}

function tick() {
  if (run.outcome || run.draft.length) return;
  if (hitstop) {
    hitstop--;
    return;
  }
  const input = controls.read(run.player);
  if (!playing) {
    if (!input.blade && !input.dash && !input.move) return;
    playing = true;
  }
  const previous = run;
  run = step(previous, input);
  const { kill, parry, blocked } = effects.update(previous, run);
  if (parry || kill) {
    hitstop = impactTicks;
    if (parry) hud.playTone(1320, 0.09, "sine");
    if (kill) hud.playTone(880, 0.12, "triangle");
  } else if (blocked) hud.playTone(330, 0.16, "sine");
  else if (input.blade) hud.playTone(previous.blades.length ? 580 : 430, 0.08, "triangle");
  else if (run.cooldown > previous.cooldown) hud.playTone(160, 0.1, "triangle");
  showStatus();
  if (run.draft.length) {
    showDraft(draft, run, relic => beginRound(chooseRelic(run, relic)));
  } else if (run.outcome) {
    const won = run.outcome === "victory";
    hud.playTone(won ? 660 : 90, 0.45, "triangle");
    showScorecard(result, run);
  }
}

function frame(now: number) {
  advance((now - lastFrame) / 1000);
  lastFrame = now;
  draw(run, now, playing, controls.aim(run.player));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
