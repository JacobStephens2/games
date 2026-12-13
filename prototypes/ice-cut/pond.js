import { createRandom } from "../shared/seed.js";
import { along, crossesCrack, iceArea, iceSpans, insideIce, remainingIceAfterCut, samePoint, segmentsWithin } from "./geometry.js";

export const POND_SIZE = 100;
export const PIKE_RADIUS = 1.8;
export const CLEAR_GOAL = 80;
const PIKE_BONUS = 100;
const ponds = [
  { lanes: [32, 58], speeds: [17, 24], fishValue: 100 },
  { lanes: [24, 48, 72], speeds: [25, 32], fishValue: 150 },
  { lanes: [17, 36, 55, 74], speeds: [33, 40], fishValue: 200 },
];
export const POND_COUNT = ponds.length;

export function createPond(seed, { number = 1, lives = 3 } = {}) {
  const { lanes, speeds, fishValue } = ponds[number - 1];
  const random = createRandom(number === 1 ? seed : JSON.stringify([seed, number]));
  const ice = [
    { x: 0, y: 0 }, { x: POND_SIZE, y: 0 },
    { x: POND_SIZE, y: POND_SIZE }, { x: 0, y: POND_SIZE },
  ];
  const fish = Array.from({ length: 7 }, () => ({
    x: random.range(8, 92),
    y: random.range(8, 92),
  }));
  const pike = lanes.map((lane) => ({
    x: random.range(12, 88),
    y: lane + random.range(0, 12),
    left: PIKE_RADIUS,
    right: POND_SIZE - PIKE_RADIUS,
    speed: random.range(...speeds),
    direction: random.int(0, 1) === 0 ? -1 : 1,
  }));

  return { ice, fish, pike, fishValue, lives, cleared: 0, score: 0, cut: null, capture: null, notice: "ready" };
}

function movePike(pike, seconds) {
  const { x, left, right, speed, direction } = pike;
  const width = right - left;
  if (width === 0) return { pike, sweep: [x, x] };

  const offset = x - left;
  const phase = direction > 0 ? offset : 2 * width - offset;
  const moved = phase + speed * seconds;
  const startLeg = Math.floor(phase / width);
  const endLeg = Math.floor(moved / width);
  const endOffset = moved % (2 * width);
  const nextX = left + Math.min(endOffset, 2 * width - endOffset);

  // The sweep includes any turnaround reached between the two samples.
  const turns = endLeg - startLeg;
  const minX = turns >= 2 || (turns === 1 && endLeg % 2 === 0) ? left : Math.min(x, nextX);
  const maxX = turns >= 2 || (turns === 1 && endLeg % 2 === 1) ? right : Math.max(x, nextX);
  return {
    pike: { ...pike, x: nextX, direction: endOffset < width ? 1 : -1 },
    sweep: [minX, maxX],
  };
}

export function advancePike(pond, seconds) {
  if (seconds <= 0 || finished(pond)) return pond;
  const patrols = pond.pike.map((pike) => movePike(pike, seconds));
  const next = { ...pond, pike: patrols.map(({ pike }) => pike) };
  const points = pond.cut?.points ?? [];
  const hit = patrols.some(({ pike, sweep: [left, right] }) => points.some((point, index) =>
    index > 0 && segmentsWithin(
      points[index - 1], point, { x: left, y: pike.y }, { x: right, y: pike.y }, PIKE_RADIUS,
    ),
  ));
  return hit ? breakCrack(next) : next;
}

function finished(pond) {
  return pond.lives === 0 || pond.cleared >= CLEAR_GOAL;
}

function breakCrack(pond) {
  const lives = pond.lives - 1;
  return { ...pond, lives, cut: null, notice: lives === 0 ? "game-over" : "pike" };
}

export function beginCut(pond, cursor) {
  if (finished(pond) || pond.cut) return pond;
  if (insideIce(pond.ice, cursor)) return { ...pond, notice: "start-on-snow" };
  return { ...pond, cut: { cursor, points: [] }, notice: "ready" };
}

export function cancelCut(pond) {
  if (!pond.cut) return pond;
  return { ...pond, cut: null, notice: pond.cut.points.length ? "canceled" : "ready" };
}

export function captureSince(previous, pond) {
  return pond.capture === previous.capture ? null : pond.capture;
}

function patrolInIce(pike, ice) {
  const openSpans = (y) => iceSpans(ice, { x: 0, y }, { x: POND_SIZE, y });
  const fitsPike = ([start, end]) => (end - start) * POND_SIZE > 2 * PIKE_RADIUS;
  let { y } = pike;
  let spans = openSpans(y).filter(fitsPike);
  if (spans.length === 0) {
    const heights = ice.map((point) => point.y);
    y = (Math.min(...heights) + Math.max(...heights)) / 2;
    const middle = openSpans(y);
    spans = middle.some(fitsPike) ? middle.filter(fitsPike) : middle;
  }

  // Prefer the nearest span on the same lane if it has room to patrol.
  let nearest;
  for (const span of spans) {
    const [start, end] = span;
    const inset = fitsPike(span) ? PIKE_RADIUS : (end - start) * POND_SIZE / 4;
    const left = start * POND_SIZE + inset;
    const right = end * POND_SIZE - inset;
    const x = Math.max(left, Math.min(pike.x, right));
    if (!nearest || Math.abs(x - pike.x) < Math.abs(nearest.x - pike.x)) {
      nearest = { x, y, left, right };
    }
  }
  return { ...pike, ...nearest };
}

function commitCut(pond, points) {
  const ice = remainingIceAfterCut(pond.ice, points);
  if (!ice) return { ...pond, cut: null, notice: "canceled" };
  // Discard floating-point noise before comparing an exact cut with the clear goal.
  const remaining = iceArea(ice) / POND_SIZE ** 2;
  const cleared = Number(((1 - remaining) * 100).toFixed(8));
  const chunkPercent = Number((cleared - pond.cleared).toFixed(8));
  const fish = pond.fish.filter((position) => insideIce(ice, position));
  const pike = [];
  const trappedPike = [];
  for (const position of pond.pike) {
    (insideIce(ice, position) ? pike : trappedPike).push(position);
  }
  const fishCaught = pond.fish.length - fish.length;
  const pikeTrapped = trappedPike.length;
  const fishScore = Math.round(fishCaught * pond.fishValue * chunkPercent / 100);
  const pikeScore = pikeTrapped * PIKE_BONUS;
  return {
    ...pond, ice, cleared, fish,
    pike: pike.map((position) => patrolInIce(position, ice)),
    score: pond.score + fishScore + pikeScore,
    capture: { chunkPercent, fishCaught, fishScore, pikeTrapped, pikeScore, trappedPike },
    cut: null,
    notice: cleared >= CLEAR_GOAL ? "cleared" : "captured",
  };
}

export function extendCut(pond, cursor, { completingOnly = false } = {}) {
  const { cut, ice } = pond;
  if (!cut || samePoint(cut.cursor, cursor)) return pond;

  const [span] = iceSpans(ice, cut.cursor, cursor);
  if (!span) return completingOnly ? pond : { ...pond, cut: { ...cut, cursor } };

  const [entry, exit] = span;
  const reachesSnow = exit < 1 || !insideIce(ice, cursor);
  if (completingOnly && !reachesSnow) return pond;
  const points = cut.points.length ? cut.points : [along(cut.cursor, cursor, entry)];
  const tip = along(cut.cursor, cursor, exit);
  if (crossesCrack(points, tip)) return { ...pond, cut: null, notice: "canceled" };
  if (pond.pike.some((pike) => segmentsWithin(points.at(-1), tip, pike, pike, PIKE_RADIUS))) {
    return breakCrack(pond);
  }

  const crack = [...points, tip];
  if (reachesSnow) return commitCut(pond, crack);
  return { ...pond, cut: { cursor, points: crack }, notice: "drawing" };
}
