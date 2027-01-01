import { isRemix } from "../kit/remix";
import { audioFeedbackPrompt } from "../kit/audio";
import { mountScreen } from "../kit/dialogs";
import { mountHud } from "../kit/hud";
import { mountShareCard } from "../kit/share";
import { nextTake } from "../kit/takes";
import { mountVote } from "../kit/vote-controls";
import { createCues, samples, stemFor, takeOrder, takes } from "./audio";
import { createRunClock } from "./clock";
import { captureFeedback, type Reward } from "./feedback";
import { bindDrag } from "./input";
import { createRenderer } from "./renderer";
import { clearGoal, perks, pondCount, type Perk, type Run } from "./simulation";
import "./style.css";

const canvas = document.querySelector("canvas")!;
const renderer = createRenderer(canvas);
const drag = bindDrag(canvas, (time, input) => advance(time, input));
const draft = document.querySelector<HTMLDialogElement>("#draft")!;
const result = document.querySelector<HTMLDialogElement>("#result")!;
mountVote(document.querySelector<HTMLElement>("#vote")!, { slug: "ice-cut", title: "Ice Cut", feedbackPrompt: audioFeedbackPrompt });
const active = document.querySelector<HTMLElement>("#active")!;
const rewards = document.querySelector<HTMLElement>("#rewards")!;
const descriptions: Record<Perk, string> = {
  "Golden Lure": "Double Golden Fish points.",
  "Safe Anchor": "Save one life per Pond when a Crack breaks.",
  "Cold Snap": "Slow all predators by 20%.",
};
const notices = {
  ready: "Drag from snow to snow.",
  "start-on-snow": "Start on the snow bank.",
  drawing: "Keep dragging to snow.",
  canceled: "Cut canceled. Drag from snow to snow.",
  captured: "Ice captured. Cut again from snow.",
  broken: "Crack broken! You lost a life.",
  saved: "Safe Anchor saved a life!",
};
let advance: ReturnType<typeof createRunClock>;
let phase: Run["phase"] = "playing";
const draftScreen = mountScreen(draft, { isStillNeeded: () => phase === "draft", returnFocus: canvas });
const resultScreen = mountScreen(result, {
  isStillNeeded: () => phase === "victory" || phase === "defeat", returnFocus: canvas,
});

document.querySelector("#goal")!.textContent = `${clearGoal}%`;
document.querySelector("progress")!.max = clearGoal;
document.querySelector("#rules")!.textContent = `Clear ${clearGoal}% of each Pond. Finish all ${pondCount} to win.`;

for (const perk of perks) {
  const button = document.createElement("button");
  const name = document.createElement("strong");
  name.textContent = perk;
  button.append(name, descriptions[perk]);
  button.addEventListener("click", event => advance(event.timeStamp, { type: "choose", perk }));
  document.querySelector("#offers")!.append(button);
}

function updateStats(run: Run, before?: Run) {
  const rounded = Math.round(run.cleared);
  const percent = run.cleared >= clearGoal ? rounded : Math.min(rounded, clearGoal - 1);
  document.querySelector("#cleared")!.textContent = `${percent}%`;
  document.querySelector("progress")!.value = percent;
  document.querySelector("#score")!.textContent = String(run.score);
  document.querySelector("#lives")!.textContent = String(run.lives);
  document.querySelector("#pond-number")!.textContent = `${run.pondNumber} / ${pondCount}`;
  let notice = notices[run.notice];
  if (run.notice === "captured" && run.pondNumber === 1 && !before?.cleared && run.predators.some(p => p.roaming)) {
    notice = "One pike roams. Watch its wake.";
  } else if (run.notice === "ready" && run.pondNumber > 1 && !run.cleared && !run.crack) {
    notice = isRemix(run.seed) ? "All pike roam. Watch their wakes." : "Pike turn at the banks. Time your cut.";
  }
  document.querySelector("#notice")!.textContent = notice;
  document.querySelector<HTMLElement>("#muskie-entry")!.hidden = run.pondNumber === 1;
  active.hidden = !run.perks.length;
  active.textContent = run.perks.join(" · ");
  if (run.perks.includes("Safe Anchor")) active.textContent += ` · ${run.anchors} left`;
}

function addReward({ text, predator }: Reward) {
  const tag = document.createElement("p");
  tag.className = predator ? "reward predator" : "reward";
  tag.textContent = text;
  tag.addEventListener("animationend", () => tag.remove(), { once: true });
  rewards.append(tag);
}

function showResult(run: Run) {
  const title = run.phase === "victory" ? "Victory" : "Game Over";
  document.querySelector("#result-title")!.textContent = title;
  const stats = [
    ["Score", String(run.score)],
    ["Ponds cleared", `${run.pondsCleared}/${pondCount}`],
    ["Biggest slice", `${Number(run.biggestSlice.toFixed(1))}%`],
    ["Golden Fish caught", String(run.fishCaught)],
    ["Pike trapped", String(run.pikeTrapped)],
    ["Muskie trapped", String(run.muskieTrapped)],
  ];
  const totals = document.querySelector("#totals")!;
  totals.replaceChildren();
  for (const [label, amount] of stats) {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    term.textContent = label;
    const value = document.createElement("dd");
    value.textContent = amount;
    row.append(term, value);
    totals.append(row);
  }
  const share = document.querySelector<HTMLElement>("#share")!;
  share.replaceChildren();
  mountShareCard(share, {
    won: run.phase === "victory",
    score: run.score,
    title: "Ice Cut", seed: run.seed, url: location.href,
    metrics: [title, ...stats.map(([label, amount]) => `${label}: ${amount}`)],
  });
  resultScreen.show();
}

function onStep(before: Run, run: Run) {
  phase = run.phase;
  cues(before, run);
  music?.select(stemFor(run));
  if (run.phase !== before.phase && (run.phase === "victory" || run.phase === "defeat")) quietPond();
  const feedback = captureFeedback(before, run);
  if (feedback) {
    feedback.rewards.forEach(addReward);
    renderer.capture(feedback, performance.now());
  }
  if (!!before.hitstop !== !!run.hitstop) canvas.classList.toggle("hit-stop", run.hitstop > 0);
  if (before.notice !== run.notice || before.cleared !== run.cleared || before.hitstop < run.hitstop) {
    updateStats(run, before);
  }
  if (before.phase === "draft") draftScreen.hide();
  if (run.phase === "draft") {
    document.querySelector("#cleared-pond")!.textContent = `Pond ${run.pondNumber} cleared!`;
    draftScreen.show();
  }
  if (run.phase === "victory" || (run.phase === "defeat" && !run.hitstop)) showResult(run);
}

let cues: ReturnType<typeof createCues>;
/** The Run's soundtrack, and the frozen pond's wind under it until the Run ends. */
let music: { select(stem: "calm" | "intense"): void } | undefined;
let stopAmbience: (() => void) | undefined;
function quietPond() {
  stopAmbience?.();
  stopAmbience = undefined;
}
const hud = mountHud(document.querySelector("header")!, seed => {
  resultScreen.hide();
  draftScreen.hide();
  canvas.classList.remove("hit-stop");
  rewards.replaceChildren();
  renderer.reset();
  cues = createCues(hud, sampled);
  quietPond();
  // Runs alternate between two soundtracks; each opens on its Calm Stem.
  music = hud.playMusic(takes[nextTake("games:ice-cut-runs", undefined, takeOrder)], "calm");
  stopAmbience = sampled.loop("pond-ambience", { volume: 2.5 });
  drag.reset();
  const now = performance.now();
  advance = createRunClock(seed, now, onStep);
  const run = advance(now);
  phase = run.phase;
  updateStats(run);
});
hud.mountReplayControls(result);
const sampled = hud.loadSamples(samples);

function frame(now: number) {
  renderer.draw(advance(now), drag.guide(), now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
