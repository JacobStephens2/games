import { audioFeedbackPrompt } from "../kit/audio";
import { mountScreen } from "../kit/dialogs";
import { mountHud } from "../kit/hud";
import { nextTake } from "../kit/takes";
import { createStepper } from "../kit/timestep";
import { mountVote } from "../kit/vote-controls";
import { bindControls } from "./controls";
import { relicBadges, renderDraft, renderScorecard } from "./dialogs";
import { createRenderer } from "./render";
import {
  chooseRelic, cooldownSeconds, dashing, parrying, recallable, roundClock, rounds, startRun, step,
  type BladePhase, type RoundPhase, type Run,
} from "./simulation";
import { cues, cuesFor, samples, stemFor, takes, type Cue, type Stem } from "./sound";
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
const throwButton = document.querySelector<HTMLButtonElement>("#throw")!;
const throwLabel = throwButton.querySelector("span")!;
const tip = document.querySelector<HTMLElement>("#tip span")!;
const controls = bindControls(canvas);
const { draw, effects } = createRenderer(canvas);
const flight: Record<BladePhase, string> = { out: "Flying", stuck: "Stuck", return: "Returning" };
const clockLabels: Record<RoundPhase, string> = {
  waves: "Waves", nextWave: "Next wave", hold: "Hold", warning: "Ring in", overtime: "Overtime", cleared: "Cleared",
};

let run: Run;
const draftScreen = mountScreen(draft, { isStillNeeded: () => run.draft.length > 0, returnFocus: canvas });
const resultScreen = mountScreen(result, { isStillNeeded: () => !!run.outcome, returnFocus: canvas });
let advance: (seconds: number) => void;
let playing = false;
let lastFrame = 0;
const impactTicks = 3;
let hitstop = 0;
let music: { select(stem: Stem): void } | undefined;
const hud = mountHud(document.querySelector("header")!, seed => {
  resultScreen.hide();
  draftScreen.hide();
  beginRound(startRun(seed));
  // Runs alternate between two soundtracks; each opens on its Calm Stem.
  music = hud.playMusic(takes[nextTake("games:rift-blade-runs")], "calm");
});
hud.mountReplayControls(result.querySelector("#restart")!);
mountVote(result.querySelector("#vote")!, { slug: "rift-blade", title: "Rift Blade", feedbackPrompt: audioFeedbackPrompt });
const sampled = hud.loadSamples(samples);

function play(cue: Cue) {
  if (cue.sample) void sampled.play(cue.sample, cue.fallback, { volume: cue.volume });
  else void hud.playNotes(cue.fallback);
}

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
  // Recall only answers once every blade has come to rest.
  const waiting = Boolean(phase) && !recallable(run);
  if (throwButton.hasAttribute("aria-disabled") !== waiting) throwButton.toggleAttribute("aria-disabled", waiting);
  if (dash.value !== charge) dash.value = charge;
  if (rivals.value !== String(run.rivals.length)) rivals.value = String(run.rivals.length);
  const hint = !playing ? "Move or throw to start." :
    run.shields === 1 ? "Shield blocks one shot." : run.shields ? `Shields ×${run.shields}` : "One hit is lethal.";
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
  if (parry || kill) hitstop = impactTicks;
  const recalled = Boolean(input.blade) && recallable(previous);
  const threw = Boolean(input.blade) && !previous.blades.length;
  cuesFor({ kill, parry, blocked, threw, recalled, dashed: run.cooldown > previous.cooldown }).forEach(play);
  music?.select(stemFor(roundClock(run).phase));
  showStatus();
  if (run.draft.length) {
    renderDraft(draft, run, relic => {
      draftScreen.hide();
      beginRound(chooseRelic(run, relic));
    });
    draftScreen.show();
  } else if (run.outcome) {
    const won = run.outcome === "victory";
    play(won ? cues.victory : cues.defeat);
    renderScorecard(result, run);
    resultScreen.show();
  }
}

function frame(now: number) {
  advance((now - lastFrame) / 1000);
  lastFrame = now;
  draw(run, now, playing, controls.aim(run.player));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
