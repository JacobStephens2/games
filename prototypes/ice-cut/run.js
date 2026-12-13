import { captureSince, CLEAR_GOAL, createPond, POND_COUNT } from "./pond.js";

export function createRun(seed) {
  return {
    seed, pond: createPond(seed), pondNumber: 1, status: "playing",
    score: 0, pondsCleared: 0, biggestSlice: 0, fishCaught: 0, pikeTrapped: 0,
  };
}

export function updateRun(run, pond) {
  if (run.status !== "playing" || pond === run.pond) return run;

  const next = { ...run, pond };
  const { lives, cleared } = pond;
  const capture = captureSince(run.pond, pond);
  if (capture) {
    next.score += pond.score - run.pond.score;
    next.biggestSlice = Math.max(run.biggestSlice, capture.chunkPercent);
    next.fishCaught += capture.fishCaught;
    next.pikeTrapped += capture.pikeTrapped;
  }

  if (lives === 0) {
    next.status = "game-over";
  } else if (cleared >= CLEAR_GOAL) {
    next.pondsCleared += 1;
    if (run.pondNumber === POND_COUNT) {
      next.status = "victory";
    } else {
      next.pondNumber += 1;
      next.pond = createPond(run.seed, { number: next.pondNumber, lives });
    }
  }
  return next;
}
