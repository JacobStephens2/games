import { expect, test } from "vitest";
import {
  FIXED_DT,
  SHRINE_CAPTURE_TIME,
  shrineDisplayState,
  SHRINE_VICTORY_SECONDS,
} from "./rules";
import { createSkirmish, stepSkirmish } from "./simulation";
import { advanceSeconds } from "./test-helpers";

test("Sacred Shrines capture uncontested, freeze while contested, neutralize/flip, and decay when abandoned", () => {
  const state = createSkirmish("shrine-rules", { aiEnabled: false });
  const center = state.shrines.find(s => s.label === "Center")!;
  const playerSpear = state.units.find(u => u.side === "player" && u.kind === "spearman")!;
  const rivalSpear = state.units.find(u => u.side === "rival" && u.kind === "spearman")!;

  // Move player unit onto Center Shrine and isolate it.
  playerSpear.x = center.x;
  playerSpear.y = center.y;
  playerSpear.order = { type: "idle" };
  state.units = [playerSpear];

  advanceSeconds(state, SHRINE_CAPTURE_TIME * 0.5);
  expect(center.owner).toBeNull();
  expect(center.captureProgress).toBeCloseTo(0.5, 2);
  expect(center.capturingSide).toBe("player");
  expect(center.contested).toBe(false);

  // Bringing a rival unit inside contests the Shrine and freezes capture progress.
  rivalSpear.x = center.x + 12;
  rivalSpear.y = center.y;
  rivalSpear.hp = 9999;
  playerSpear.hp = 9999;
  rivalSpear.order = { type: "idle" };
  state.units = [playerSpear, rivalSpear];
  const frozenProgress = center.captureProgress;
  advanceSeconds(state, 1.5);
  expect(center.contested).toBe(true);
  expect(center.capturingSide).toBeNull();
  expect(center.captureProgress).toBeCloseTo(frozenProgress, 4);

  // Removing the rival lets the player finish capturing the Shrine.
  state.units = [playerSpear];
  advanceSeconds(state, SHRINE_CAPTURE_TIME * 0.6);
  expect(center.owner).toBe("player");
  expect(center.captureProgress).toBe(1);
  expect(center.contested).toBe(false);

  // Replacing with an uncontested rival neutralizes, then flips ownership to rival.
  state.units = [rivalSpear];
  advanceSeconds(state, SHRINE_CAPTURE_TIME + 0.1);
  expect(center.owner).toBeNull();
  expect(center.captureProgress).toBeLessThanOrEqual(0);
  advanceSeconds(state, SHRINE_CAPTURE_TIME);
  expect(center.owner).toBe("rival");
  expect(center.captureProgress).toBe(-1);

  // Abandoned partial capture on a neutral Shrine decays back toward zero.
  const north = state.shrines.find(s => s.label === "North")!;
  playerSpear.x = north.x;
  playerSpear.y = north.y;
  state.units = [playerSpear];
  advanceSeconds(state, SHRINE_CAPTURE_TIME * 0.4);
  const partial = north.captureProgress;
  expect(partial).toBeGreaterThan(0.3);
  state.units = [];
  advanceSeconds(state, 2);
  expect(north.captureProgress).toBeLessThan(partial);
  advanceSeconds(state, SHRINE_CAPTURE_TIME * 2);
  expect(north.captureProgress).toBe(0);
});

test("contesting a held Sacred Shrine pauses its owner's victory clock", () => {
  const run = createSkirmish("shrine-contest", { aiEnabled: false });
  const [center, north] = run.shrines;
  for (const shrine of [center, north]) {
    shrine.owner = "player";
    shrine.captureProgress = 1;
  }
  const defender = run.units.find(u => u.side === "player" && u.kind === "spearman")!;
  const raider = run.units.find(u => u.side === "rival" && u.kind === "spearman")!;
  for (const unit of [defender, raider]) {
    unit.x = north.x;
    unit.y = north.y;
    unit.hp = 9999;
    unit.order = { type: "idle" };
  }
  run.units = [defender, raider];

  advanceSeconds(run, SHRINE_VICTORY_SECONDS + 5);
  expect(north.contested).toBe(true);
  expect(north.owner).toBe("player");
  expect(run.sides.player.shrineHoldSeconds).toBe(0);
  expect(run.result).toBeNull();
});

test("holding at least 2 of 3 Sacred Shrines runs a 90-second cumulative victory clock for both sides", () => {
  const winRun = createSkirmish("shrine-win", { aiEnabled: false });
  const [center, north] = winRun.shrines;
  winRun.units = [];

  // Holding only 1 Shrine never advances the victory clock.
  center.owner = "player";
  center.captureProgress = 1;
  advanceSeconds(winRun, 20);
  expect(winRun.sides.player.shrineHoldSeconds).toBe(0);
  expect(winRun.result).toBeNull();

  // Holding 2 Shrines accumulates 40 seconds, then losing 1 pauses WITHOUT resetting.
  north.owner = "player";
  north.captureProgress = 1;
  advanceSeconds(winRun, 40);
  expect(winRun.sides.player.shrineHoldSeconds).toBeCloseTo(40, 2);
  expect(winRun.result).toBeNull();

  north.owner = null;
  north.captureProgress = 0;
  advanceSeconds(winRun, 15);
  expect(winRun.sides.player.shrineHoldSeconds).toBeCloseTo(40, 2);
  expect(winRun.result).toBeNull();

  // Regaining the 2nd Shrine resumes cumulatively and triggers Sacred Shrines victory at 90s.
  north.owner = "player";
  north.captureProgress = 1;
  advanceSeconds(winRun, SHRINE_VICTORY_SECONDS - 40 + 0.5);
  expect(winRun.sides.player.shrineHoldSeconds).toBe(SHRINE_VICTORY_SECONDS);
  expect(winRun.result).toBe("victory");
  expect(winRun.victoryReason).toBe("sacredShrines");

  // Defeat parity: rival holding 2 Shrines for 90 cumulative seconds ends in defeat.
  const lossRun = createSkirmish("shrine-loss", { aiEnabled: false });
  lossRun.units = [];
  lossRun.shrines[0].owner = "rival";
  lossRun.shrines[0].captureProgress = -1;
  lossRun.shrines[2].owner = "rival";
  lossRun.shrines[2].captureProgress = -1;
  advanceSeconds(lossRun, SHRINE_VICTORY_SECONDS + 0.5);
  expect(lossRun.sides.rival.shrineHoldSeconds).toBe(SHRINE_VICTORY_SECONDS);
  expect(lossRun.result).toBe("defeat");
  expect(lossRun.victoryReason).toBe("sacredShrines");
});

test("capturing a Sacred Shrine emits a burst effect distinct from techUpgrade", () => {
  const state = createSkirmish("shrine-effect", { aiEnabled: false });
  const center = state.shrines.find(s => s.label === "Center")!;
  const spear = state.units.find(u => u.side === "player" && u.kind === "spearman")!;
  spear.x = center.x;
  spear.y = center.y;
  spear.order = { type: "idle" };
  state.units = [spear];
  state.effects = [];

  let sawShrineEvent = false;
  for (let i = 0; i < Math.ceil((SHRINE_CAPTURE_TIME + 1) / FIXED_DT); i++) {
    stepSkirmish(state, FIXED_DT);
    if (state.events.some(e => e.type === "shrineCaptured" && e.side === "player")) {
      sawShrineEvent = true;
      break;
    }
  }
  expect(sawShrineEvent).toBe(true);
  expect(state.effects.some(fx => fx.kind === "burst" && fx.x === center.x && fx.y === center.y)).toBe(true);
  expect(state.effects.some(fx => fx.kind === "techUpgrade")).toBe(false);
});

test("shrineDisplayState classifies contested, owned, capturing, and neutral shrines for HUD and renderer", () => {
  const state = createSkirmish("shrine-display", { aiEnabled: false });
  const shrine = state.shrines[0];
  expect(shrineDisplayState(shrine)).toEqual({ kind: "neutral" });

  shrine.captureProgress = 0.4;
  expect(shrineDisplayState(shrine)).toEqual({ kind: "capturing", side: "player" });
  shrine.captureProgress = -0.4;
  expect(shrineDisplayState(shrine)).toEqual({ kind: "capturing", side: "rival" });

  shrine.owner = "rival";
  shrine.captureProgress = -1;
  expect(shrineDisplayState(shrine)).toEqual({ kind: "owned", side: "rival" });

  shrine.contested = true;
  expect(shrineDisplayState(shrine)).toEqual({ kind: "contested" });
});
