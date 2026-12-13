import { mountSeedControls } from "../shared/seed-controls.js";
import { advancePike, beginCut, cancelCut, CLEAR_GOAL, createPond, extendCut } from "./pond.js";
import { createPondView } from "./pond-view.js";

const THUMB_OFFSET = 28;
const messages = {
  ready: "Drag from snow to snow.",
  drawing: "Keep dragging to snow.",
  canceled: "Cut canceled. Drag from snow to snow.",
  captured: "Ice captured. Start another cut on snow.",
  "start-on-snow": "Start the cut on snow.",
  pike: "A Pike broke the crack. Try another cut.",
  "game-over": "Game Over. Replay to try again.",
  cleared: "Pond cleared! Replay or try a new seed.",
};

const canvas = document.querySelector("canvas");
const view = createPondView(canvas);
const notice = document.querySelector("#notice");
const lives = document.querySelector("#lives");
const score = document.querySelector("#score");
const cleared = document.querySelector("#cleared");
let pond;
let guide = null;
let pointerId = null;

function show(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function updateHud() {
  const reachedGoal = pond.cleared >= CLEAR_GOAL;
  const rounded = Math.round(pond.cleared);
  show(cleared, `${reachedGoal ? rounded : Math.min(CLEAR_GOAL - 1, rounded)}%`);
  show(lives, String(pond.lives));
  show(score, String(pond.score));
  show(notice, messages[pond.notice]);
}

function aim(event) {
  const bounds = canvas.getBoundingClientRect();
  const contact = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  guide = { contact, cursor: { x: contact.x, y: contact.y - THUMB_OFFSET } };
  return view.toPond(guide.cursor);
}

function endDrag() {
  const previousPointer = pointerId;
  pointerId = null;
  guide = null;
  if (previousPointer !== null && canvas.hasPointerCapture(previousPointer)) {
    canvas.releasePointerCapture(previousPointer);
  }
}

canvas.addEventListener("pointerdown", (event) => {
  if (pointerId !== null || event.button !== 0) return;
  pointerId = event.pointerId;
  canvas.setPointerCapture(pointerId);
  pond = beginCut(pond, aim(event));
  updateHud();
});

canvas.addEventListener("pointermove", (event) => {
  if (event.pointerId !== pointerId) return;
  const samples = event.getCoalescedEvents?.() ?? [];
  for (const sample of [...samples, event]) {
    pond = extendCut(pond, aim(sample));
  }
  updateHud();
});

function cancelDrag(event) {
  if (event.pointerId !== pointerId) return;
  endDrag();
  pond = cancelCut(pond);
  updateHud();
}

canvas.addEventListener("pointerup", cancelDrag);
canvas.addEventListener("pointercancel", cancelDrag);
canvas.addEventListener("lostpointercapture", cancelDrag);

mountSeedControls(document.querySelector("#seed-controls"), (seed) => {
  endDrag();
  pond = createPond(seed);
  updateHud();
});

let lastFrame = performance.now();
function frame(now) {
  const previousNotice = pond.notice;
  pond = advancePike(pond, Math.min((now - lastFrame) / 1000, 0.1));
  if (pond.notice !== previousNotice) updateHud();
  lastFrame = now;
  view.draw(pond, guide);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
