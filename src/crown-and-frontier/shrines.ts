import {
  countClockShrines,
  distanceBetween,
  opponentOf,
  type SacredShrine,
  SHRINE_CAPTURE_TIME,
  SHRINE_DECAY_FACTOR,
  SHRINE_VICTORY_REQUIRED,
  SHRINE_VICTORY_SECONDS,
  type Side,
  type SkirmishState,
} from "./rules";

function advanceShrineCapture(
  state: SkirmishState,
  shrine: SacredShrine,
  side: Side,
  captureStep: number,
): void {
  const direction = side === "player" ? 1 : -1;
  const enemy = opponentOf(side);
  const next = shrine.captureProgress + direction * captureStep;
  shrine.captureProgress = Math.max(-1, Math.min(1, next));

  if (shrine.owner === enemy && shrine.captureProgress * direction >= -1e-6) {
    shrine.owner = null;
    if (shrine.captureProgress * direction < 0) shrine.captureProgress = 0;
    state.events.push({ type: "shrineNeutralized", shrineId: shrine.id, label: shrine.label, previousOwner: enemy });
  }

  if (shrine.captureProgress * direction >= 1 - 1e-6) {
    shrine.captureProgress = direction;
    shrine.capturingSide = null;
    if (shrine.owner !== side) {
      shrine.owner = side;
      state.events.push({ type: "shrineCaptured", shrineId: shrine.id, label: shrine.label, side });
      state.effects.push({ kind: "burst", x: shrine.x, y: shrine.y, age: 0, duration: 0.65 });
    }
  } else {
    shrine.capturingSide = side;
  }
}

export function stepShrines(state: SkirmishState, dt: number): void {
  const captureStep = dt / SHRINE_CAPTURE_TIME;
  const decayStep = captureStep * SHRINE_DECAY_FACTOR;

  for (const shrine of state.shrines) {
    let playerCount = 0;
    let rivalCount = 0;
    for (const unit of state.units) {
      if (unit.hp <= 0) continue;
      if (distanceBetween(unit, shrine) <= shrine.radius) {
        if (unit.side === "player") playerCount++;
        else rivalCount++;
      }
    }

    const wasContested = shrine.contested;
    if (playerCount > 0 && rivalCount > 0) {
      shrine.contested = true;
      shrine.capturingSide = null;
      if (!wasContested) {
        state.events.push({ type: "shrineContested", shrineId: shrine.id, label: shrine.label });
        state.effects.push({ kind: "alert", x: shrine.x, y: shrine.y, age: 0, duration: 0.6 });
      }
      continue;
    }

    shrine.contested = false;
    if (playerCount > 0) {
      advanceShrineCapture(state, shrine, "player", captureStep);
      continue;
    }
    if (rivalCount > 0) {
      advanceShrineCapture(state, shrine, "rival", captureStep);
      continue;
    }

    shrine.capturingSide = null;
    if (shrine.owner === null) {
      if (Math.abs(shrine.captureProgress) <= decayStep) {
        shrine.captureProgress = 0;
      } else {
        shrine.captureProgress -= Math.sign(shrine.captureProgress) * decayStep;
      }
    } else {
      const target = shrine.owner === "player" ? 1 : -1;
      if (shrine.captureProgress !== target) {
        shrine.captureProgress = target > 0
          ? Math.min(1, shrine.captureProgress + decayStep)
          : Math.max(-1, shrine.captureProgress - decayStep);
      }
    }
  }

  for (const side of ["player", "rival"] as const) {
    if (countClockShrines(state.shrines, side) < SHRINE_VICTORY_REQUIRED) continue;
    const prev = state.sides[side].shrineHoldSeconds;
    const next = Math.min(SHRINE_VICTORY_SECONDS, prev + dt);
    state.sides[side].shrineHoldSeconds = next;
    for (const remaining of [30, 10]) {
      const threshold = SHRINE_VICTORY_SECONDS - remaining;
      if (prev < threshold && next >= threshold) {
        state.events.push({ type: "shrineCountdownMilestone", side, remainingSeconds: remaining });
      }
    }
  }
}
