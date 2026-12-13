import { mountSeedControls } from "../shared/seed-controls.js";
import { copyWhatsAppResult, formatWhatsAppResult } from "../shared/share.js";
import { mountIceAudio } from "./ice-audio.js";
import { advancePike, beginCut, cancelCut, captureSince, CLEAR_GOAL, extendCut, POND_COUNT } from "./pond.js";
import { createPondView } from "./pond-view.js";
import { createRun, updateRun } from "./run.js";

const THUMB_OFFSET = 40;
const HIT_STOP_MS = 180;
const SHARE_TAP_SLOP = 10;
const messages = {
  ready: "Clear 80% to advance.",
  drawing: "Keep dragging to snow.",
  canceled: "Cut canceled. Drag from snow to snow.",
  captured: "Ice captured. Start another cut on snow.",
  "start-on-snow": "Start the cut on snow.",
  pike: "A Pike broke the crack. Try another cut.",
  "game-over": "Game Over. Replay to try again.",
  cleared: "All three ponds cleared.",
};

const canvas = document.querySelector("canvas");
canvas.style.setProperty("--hit-stop-duration", `${HIT_STOP_MS}ms`);
const view = createPondView(canvas);
const audio = mountIceAudio(document.querySelector("#audio-control"));
const hint = document.querySelector("#ice-help");
const notice = document.querySelector("#notice");
const lives = document.querySelector("#lives");
const score = document.querySelector("#score");
const cleared = document.querySelector("#cleared");
const pondNumber = document.querySelector("#pond-number");
const rewards = document.querySelector("#rewards");
const result = document.querySelector("#result");
const resultTitle = document.querySelector("#result-title");
const share = document.querySelector("#share");
const copy = document.querySelector("#copy-result");
const copyStatus = document.querySelector("#copy-status");
const copyText = document.querySelector("#copy-text");
const percentage = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
let run;
let guide = null;
let pointerId = null;
let hitStopUntil = 0;
let lastFrame = performance.now();
let shareTouch = null;

function withinShareTap(touch) {
  return shareTouch?.identifier === touch.identifier &&
    Math.hypot(touch.clientX - shareTouch.clientX, touch.clientY - shareTouch.clientY) <= SHARE_TAP_SLOP;
}

share.addEventListener("touchstart", ({ touches }) => {
  shareTouch = touches.length === 1 ? touches[0] : null;
}, { passive: true });

share.addEventListener("touchmove", ({ touches, changedTouches }) => {
  if (touches.length !== 1 || !withinShareTap(changedTouches[0])) shareTouch = null;
}, { passive: true });

for (const type of ["touchcancel", "contextmenu"]) {
  share.addEventListener(type, () => { shareTouch = null; });
}

share.addEventListener("touchend", (event) => {
  const release = event.changedTouches[0];
  const tap = withinShareTap(release);
  shareTouch = null;
  if (!tap || event.touches.length || !event.cancelable) return;
  if (!share.contains(document.elementFromPoint(release.clientX, release.clientY))) return;

  // Activate on release even when Chrome omits the click after a touch gesture.
  event.preventDefault();
  share.click();
}, { passive: false });

function show(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function updateHud() {
  const { pond } = run;
  const reachedGoal = pond.cleared >= CLEAR_GOAL;
  const rounded = Math.round(pond.cleared);
  show(cleared, `${reachedGoal ? rounded : Math.min(CLEAR_GOAL - 1, rounded)}%`);
  show(lives, String(pond.lives));
  show(score, String(run.score));
  show(pondNumber, `${run.pondNumber} / ${POND_COUNT}`);
  show(notice, messages[pond.notice]);
}

function showResult() {
  const biggest = `${percentage.format(run.biggestSlice)}%`;
  const ponds = `${run.pondsCleared}/${POND_COUNT}`;
  const stats = [
    ["score", "Score", run.score], ["ponds", "Ponds cleared", ponds],
    ["slice", "Biggest slice", biggest], ["fish", "Golden Fish caught", run.fishCaught],
    ["pike", "Pike trapped", run.pikeTrapped],
  ];
  for (const [id, , value] of stats) show(document.querySelector(`#result-${id}`), String(value));
  const card = formatWhatsAppResult({
    title: "Ice Cut", seed: run.seed, url: window.location.href,
    scores: stats.map(([, label, value]) => `${label}: ${value}`),
  });
  const destination = new URL("https://api.whatsapp.com/send");
  destination.searchParams.set("text", card);
  share.href = destination.href;
  show(copyStatus, "");
  copyText.hidden = true;
  copy.onclick = () => copyWhatsAppResult(card, { status: copyStatus, fallback: copyText });
  show(resultTitle, run.status === "victory" ? "Victory" : "Game Over");
  result.hidden = false;
  resultTitle.focus({ preventScroll: true });
}

function addReward(text, pike = false) {
  const tag = document.createElement("p");
  tag.className = pike ? "reward pike" : "reward";
  tag.textContent = text;
  tag.addEventListener("animationend", () => tag.remove(), { once: true });
  rewards.append(tag);
}

function showCapture(capture, clearedIce) {
  const { chunkPercent, fishCaught, fishScore, pikeTrapped, pikeScore } = capture;
  if (fishCaught) addReward(`${fishCaught} Golden Fish × ${percentage.format(chunkPercent)}%  +${fishScore}`);
  if (pikeTrapped) addReward(`${pikeTrapped} Pike trapped  +${pikeScore}`, true);
  view.animateCapture(capture.trappedPike, clearedIce, performance.now());
  audio.capture(capture);
}

function play(pond) {
  const previous = run.pond;
  run = updateRun(run, pond);
  if (pond === previous) return;
  const capture = captureSince(previous, pond);

  if (pond.lives < previous.lives) {
    hitStopUntil = performance.now() + HIT_STOP_MS;
    canvas.classList.add("hit-stop");
    endDrag();
    audio.loseLife();
  } else if (capture) {
    endDrag();
    showCapture(capture, pond.cleared >= CLEAR_GOAL ? previous.ice : null);
    if (run.status === "victory") showResult();
  }
  if (run.pond !== pond || pond.notice !== previous.notice) updateHud();
}

function aim(event) {
  const bounds = canvas.getBoundingClientRect();
  const contact = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  // Taper the offset near the bottom so the thumb can still reach its snow bank.
  const offset = event.pointerType === "touch" ? Math.min(THUMB_OFFSET, 2 * Math.max(0, bounds.height - contact.y)) : 0;
  const cursor = {
    x: Math.max(0, Math.min(bounds.width, contact.x)),
    y: Math.max(0, Math.min(bounds.height, contact.y - offset)),
  };
  guide = event.pointerType === "touch" ? { contact, cursor } : null;
  return view.toPond(cursor);
}

function endDrag() {
  const previousPointer = pointerId;
  pointerId = null;
  guide = null;
  if (previousPointer !== null && canvas.hasPointerCapture(previousPointer)) {
    canvas.releasePointerCapture(previousPointer);
  }
}

window.addEventListener("pointerdown", () => { hint.hidden = true; }, { once: true });

canvas.addEventListener("pointerdown", (event) => {
  if (pointerId !== null || event.button !== 0 || run.status !== "playing" || performance.now() < hitStopUntil) return;
  pointerId = event.pointerId;
  canvas.setPointerCapture(pointerId);
  play(beginCut(run.pond, aim(event)));
});

canvas.addEventListener("pointermove", (event) => {
  if (event.pointerId !== pointerId) return;
  const samples = event.getCoalescedEvents?.() ?? [];
  const previousCut = run.pond.cut;
  for (const sample of [...samples, event]) {
    play(extendCut(run.pond, aim(sample)));
    if (pointerId === null) break;
  }
  if (run.pond.cut?.points.length > (previousCut?.points.length ?? 0)) audio.scrape(performance.now());
});

function cancelDrag(event) {
  if (event.pointerId !== pointerId) return;
  endDrag();
  play(cancelCut(run.pond));
}

canvas.addEventListener("pointerup", (event) => {
  if (event.pointerId !== pointerId) return;
  play(extendCut(run.pond, aim(event), { completingOnly: true }));
  cancelDrag(event);
});
canvas.addEventListener("pointercancel", cancelDrag);
canvas.addEventListener("lostpointercapture", cancelDrag);

mountSeedControls(document.querySelector("#seed-controls"), (seed) => {
  endDrag();
  run = createRun(seed);
  hitStopUntil = 0;
  canvas.classList.remove("hit-stop");
  result.hidden = true;
  rewards.replaceChildren();
  view.resetEffects();
  updateHud();
}, { replayLabel: "Replay Seed" });

function frame(now) {
  if (lastFrame < hitStopUntil && now >= hitStopUntil) {
    canvas.classList.remove("hit-stop");
    if (run.status === "game-over") showResult();
  }
  const seconds = (now - Math.max(lastFrame, hitStopUntil)) / 1000;
  play(advancePike(run.pond, Math.min(seconds, 0.1)));
  lastFrame = now;
  view.draw(run.pond, guide, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
