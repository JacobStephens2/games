import { expect, test } from "vitest";
import {
  BUILDING_STATS,
  distanceBetween,
  FIXED_DT,
  MAX_QUEUE_LENGTH,
  STARTING_RESOURCES,
  TECH_UPGRADE_TIME,
  UNIT_STATS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";
import { applyCommand, createSkirmish, stepSkirmish } from "./simulation";
import { advanceSeconds } from "./test-helpers";

test("generates a deterministic symmetric-fair seeded map with Keeps, resources, woodlines, choke ramps, and build footprints", () => {
  const first = createSkirmish("frontier-alpha");
  const repeat = createSkirmish("frontier-alpha");
  const other = createSkirmish("frontier-beta");

  expect(repeat.buildings).toEqual(first.buildings);
  expect(repeat.nodes).toEqual(first.nodes);
  expect(repeat.map.ramps).toEqual(first.map.ramps);
  expect(repeat.map.obstacles).toEqual(first.map.obstacles);

  const playerKeep = first.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  const rivalKeep = first.buildings.find(b => b.side === "rival" && b.kind === "keep")!;
  expect(playerKeep.status).toBe("built");
  expect(rivalKeep.status).toBe("built");
  expect(playerKeep.x + rivalKeep.x).toBeCloseTo(WORLD_WIDTH, 5);
  expect(playerKeep.y + rivalKeep.y).toBeCloseTo(WORLD_HEIGHT, 5);

  const otherKeep = other.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  expect({ x: otherKeep.x, y: otherKeep.y }).not.toEqual({ x: playerKeep.x, y: playerKeep.y });

  for (const kind of ["barracks", "range", "stable"] as const) {
    const pFootprint = first.buildings.find(b => b.side === "player" && b.kind === kind)!;
    const rFootprint = first.buildings.find(b => b.side === "rival" && b.kind === kind)!;
    expect(pFootprint.status).toBe("footprint");
    expect(rFootprint.status).toBe("footprint");
    expect(distanceBetween(playerKeep, pFootprint)).toBeCloseTo(distanceBetween(rivalKeep, rFootprint), 5);
  }

  for (const kind of ["food", "gold"] as const) {
    const nodes = first.nodes.filter(n => n.kind === kind);
    expect(nodes.length).toBeGreaterThanOrEqual(2);
    const pDists = nodes.map(n => Math.round(distanceBetween(playerKeep, n) * 100) / 100).sort((a, b) => a - b);
    const rDists = nodes.map(n => Math.round(distanceBetween(rivalKeep, n) * 100) / 100).sort((a, b) => a - b);
    expect(pDists).toEqual(rDists);
  }

  // Verify exact symmetry holds across additional Seeds.
  for (const seed of ["2026-12-14", "iron-ridge", "high-crown"]) {
    const sample = createSkirmish(seed);
    const pKeep = sample.buildings.find(b => b.side === "player" && b.kind === "keep")!;
    const rKeep = sample.buildings.find(b => b.side === "rival" && b.kind === "keep")!;
    const pFood = sample.nodes.filter(n => n.kind === "food").map(n => Math.round(distanceBetween(pKeep, n))).sort((a, b) => a - b);
    const rFood = sample.nodes.filter(n => n.kind === "food").map(n => Math.round(distanceBetween(rKeep, n))).sort((a, b) => a - b);
    const pGold = sample.nodes.filter(n => n.kind === "gold").map(n => Math.round(distanceBetween(pKeep, n))).sort((a, b) => a - b);
    const rGold = sample.nodes.filter(n => n.kind === "gold").map(n => Math.round(distanceBetween(rKeep, n))).sort((a, b) => a - b);
    expect(pFood).toEqual(rFood);
    expect(pGold).toEqual(rGold);
  }

  expect(first.map.obstacles.some(o => o.kind === "woodline")).toBe(true);
  expect(first.map.obstacles.some(o => o.kind === "ridge")).toBe(true);
  expect(first.map.ramps.length).toBeGreaterThanOrEqual(2);
  expect(first.shrines).toHaveLength(3);
  expect(first.shrines.map(s => s.label)).toEqual(["Center", "North", "South"]);
  const pShrineDists = first.shrines.map(s => Math.round(distanceBetween(playerKeep, s) * 100) / 100).sort((a, b) => a - b);
  const rShrineDists = first.shrines.map(s => Math.round(distanceBetween(rivalKeep, s) * 100) / 100).sort((a, b) => a - b);
  expect(pShrineDists).toEqual(rShrineDists);
  expect(first.shrines.every(s => s.owner === null && s.captureProgress === 0 && !s.contested)).toBe(true);
});

test("auto-rallying Villagers gather Food and Gold symmetrically, respond to gather orders, and switch on depletion", () => {
  const state = createSkirmish("economy-check", { aiEnabled: false });
  const playerStart = { ...state.sides.player.resources };
  expect(playerStart).toEqual(STARTING_RESOURCES);

  // Advance 12 seconds: 2 Food villagers and 1 Gold villager complete multiple deterministic drop-off cycles.
  advanceSeconds(state, 12);

  const playerFoodGain = state.sides.player.resources.food - STARTING_RESOURCES.food;
  const playerGoldGain = state.sides.player.resources.gold - STARTING_RESOURCES.gold;
  const rivalFoodGain = state.sides.rival.resources.food - STARTING_RESOURCES.food;
  const rivalGoldGain = state.sides.rival.resources.gold - STARTING_RESOURCES.gold;

  // 2 Food villagers should deliver roughly double 1 Gold villager and match rival symmetrically.
  expect(playerFoodGain).toBeGreaterThanOrEqual(40);
  expect(playerGoldGain).toBeGreaterThanOrEqual(20);
  expect(playerFoodGain).toBeGreaterThan(playerGoldGain);
  expect(playerFoodGain).toBe(rivalFoodGain);
  expect(playerGoldGain).toBe(rivalGoldGain);

  // Reassign all player villagers to the home Gold node and verify Gold rises faster than Food.
  const playerVillagers = state.units.filter(u => u.side === "player" && u.kind === "villager");
  const playerKeep = state.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  const homeGold = state.nodes
    .filter(n => n.kind === "gold")
    .sort((a, b) => distanceBetween(playerKeep, a) - distanceBetween(playerKeep, b))[0];
  expect(applyCommand(state, {
    type: "gather",
    side: "player",
    unitIds: playerVillagers.map(v => v.id),
    nodeId: homeGold.id,
  })).toBe(true);

  const foodBefore = state.sides.player.resources.food;
  const goldBefore = state.sides.player.resources.gold;
  advanceSeconds(state, 10);
  expect(state.sides.player.resources.gold - goldBefore).toBeGreaterThanOrEqual(50);
  expect(state.sides.player.resources.food - foodBefore).toBeLessThanOrEqual(20);

  // Depleting that Gold node should auto-switch villagers to another Gold node without getting stuck idle.
  homeGold.amount = 0;
  advanceSeconds(state, 1);
  expect(playerVillagers.every(v => v.order.type === "gather" && v.order.nodeId !== homeGold.id)).toBe(true);
});

test("builds all three training sites, runs unit production queues, and auto-rallies new Villagers", () => {
  const state = createSkirmish("production-check");
  const keep = state.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  const barracks = state.buildings.find(b => b.side === "player" && b.kind === "barracks")!;
  const range = state.buildings.find(b => b.side === "player" && b.kind === "range")!;

  // Cannot queue soldiers before their production building stands.
  expect(applyCommand(state, { type: "queue", side: "player", kind: "spearman" })).toBe(false);
  expect(applyCommand(state, { type: "queue", side: "player", kind: "archer" })).toBe(false);
  expect(state.sides.player.resources).toEqual(STARTING_RESOURCES);

  // Set Keep rally to home Gold node and queue a Villager.
  const homeGold = state.nodes
    .filter(n => n.kind === "gold")
    .sort((a, b) => distanceBetween(keep, a) - distanceBetween(keep, b))[0];
  expect(applyCommand(state, { type: "setRallyNode", side: "player", nodeId: homeGold.id })).toBe(true);
  expect(applyCommand(state, { type: "queue", side: "player", kind: "villager" })).toBe(true);
  expect(state.sides.player.resources.food).toBe(STARTING_RESOURCES.food - UNIT_STATS.villager.cost.food);
  expect(keep.queue).toHaveLength(1);

  // Construct Barracks and Range on their footprints.
  expect(applyCommand(state, { type: "build", side: "player", kind: "barracks" })).toBe(true);
  expect(applyCommand(state, { type: "build", side: "player", kind: "range" })).toBe(true);
  expect(barracks.status).toBe("building");
  expect(range.status).toBe("building");
  // Duplicate build while already constructing is rejected.
  expect(applyCommand(state, { type: "build", side: "player", kind: "barracks" })).toBe(false);

  advanceSeconds(state, BUILDING_STATS.range.buildTime + 0.1);
  expect(barracks.status).toBe("built");
  expect(barracks.hp).toBe(BUILDING_STATS.barracks.maxHp);
  expect(range.status).toBe("built");
  expect(range.hp).toBe(BUILDING_STATS.range.maxHp);

  // Finish Villager training and confirm auto-rally onto the Keep's rallied Gold node.
  const villagersBefore = state.units.filter(u => u.side === "player" && u.kind === "villager").length;
  advanceSeconds(state, 2);
  const villagersAfter = state.units.filter(u => u.side === "player" && u.kind === "villager");
  expect(villagersAfter).toHaveLength(villagersBefore + 1);
  const newest = villagersAfter[villagersAfter.length - 1];
  expect(newest.order).toEqual({ type: "gather", nodeId: homeGold.id, phase: "toNode" });

  // A completed Range does not unlock Riders, even with enough resources.
  const stable = state.buildings.find(b => b.side === "player" && b.kind === "stable")!;
  expect(applyCommand(state, { type: "queue", side: "player", kind: "rider" })).toBe(false);
  expect(applyCommand(state, { type: "build", side: "player", kind: "stable" })).toBe(true);
  advanceSeconds(state, BUILDING_STATS.stable.buildTime + 0.1);
  expect(stable.status).toBe("built");

  // Give ample resources and queue Spearman, Archer, Rider. Check each queue separately.
  state.sides.player.resources = { food: 600, gold: 400 };
  expect(applyCommand(state, { type: "queue", side: "player", kind: "spearman" })).toBe(true);
  expect(applyCommand(state, { type: "queue", side: "player", kind: "archer" })).toBe(true);
  expect(applyCommand(state, { type: "queue", side: "player", kind: "rider" })).toBe(true);
  expect(barracks.queue.map(item => item.kind)).toEqual(["spearman"]);
  expect(range.queue.map(item => item.kind)).toEqual(["archer"]);
  expect(stable.queue.map(item => item.kind)).toEqual(["rider"]);

  for (let i = 1; i < MAX_QUEUE_LENGTH; i++) {
    expect(applyCommand(state, { type: "queue", side: "player", kind: "spearman" })).toBe(true);
  }
  expect(applyCommand(state, { type: "queue", side: "player", kind: "spearman" })).toBe(false);

  const countKind = (kind: "spearman" | "archer" | "rider") =>
    state.units.filter(u => u.side === "player" && u.kind === kind).length;
  const beforeCounts = { spearman: countKind("spearman"), archer: countKind("archer"), rider: countKind("rider") };

  advanceSeconds(state, 9);
  expect(countKind("spearman")).toBeGreaterThanOrEqual(beforeCounts.spearman + 2);
  expect(countKind("archer")).toBe(beforeCounts.archer + 1);
  expect(countKind("rider")).toBe(beforeCounts.rider + 1);
});

test("enforces distinct unit speeds/ranges and the 3-way counter triangle (Spearman > Rider > Archer > Spearman)", () => {
  expect(UNIT_STATS.rider.speed).toBeGreaterThan(UNIT_STATS.archer.speed);
  expect(UNIT_STATS.archer.speed).toBeGreaterThan(UNIT_STATS.spearman.speed);
  expect(UNIT_STATS.spearman.speed).toBeGreaterThan(UNIT_STATS.villager.speed);
  expect(UNIT_STATS.archer.range).toBeGreaterThan(UNIT_STATS.rider.range * 4);

  const matchups: ReadonlyArray<readonly ["spearman" | "rider" | "archer", "spearman" | "rider" | "archer"]> = [
    ["spearman", "rider"],
    ["rider", "archer"],
    ["archer", "spearman"],
  ];

  for (const [winnerKind, loserKind] of matchups) {
    const state = createSkirmish(`triangle-${winnerKind}-${loserKind}`, { aiEnabled: false });
    const ramp = state.map.ramps[0];
    const templateP = state.units.find(u => u.side === "player" && u.kind === winnerKind)!;
    const templateR = state.units.find(u => u.side === "rival" && u.kind === loserKind)!;

    // Isolate a symmetric 1v1 duel across the central ramp (130 world units apart, within Archer range).
    templateP.x = ramp.x - 65;
    templateP.y = ramp.y;
    templateP.order = { type: "idle" };
    templateR.x = ramp.x + 65;
    templateR.y = ramp.y;
    templateR.order = { type: "idle" };
    state.units = [templateP, templateR];

    expect(applyCommand(state, {
      type: "attackMove",
      side: "player",
      unitIds: [templateP.id],
      target: { x: ramp.x + 65, y: ramp.y },
    })).toBe(true);
    expect(applyCommand(state, {
      type: "attackMove",
      side: "rival",
      unitIds: [templateR.id],
      target: { x: ramp.x - 65, y: ramp.y },
    })).toBe(true);

    advanceSeconds(state, 10);

    const survivors = state.units.map(u => `${u.side}:${u.kind}`);
    expect(survivors, `${winnerKind} should defeat ${loserKind}`).toEqual([`player:${winnerKind}`]);
    expect(state.units[0].hp).toBeGreaterThan(0);
  }
});

test("attack-move navigates around obstacles, autonomously engages hostiles en route, and resumes advancing", () => {
  const state = createSkirmish("attack-move-check", { aiEnabled: false });
  const playerSoldiers = state.units.filter(u => u.side === "player" && u.kind !== "villager");
  const rivalKeep = state.buildings.find(b => b.side === "rival" && b.kind === "keep")!;

  // Move player soldiers across the map with attack-move toward rival territory.
  expect(applyCommand(state, {
    type: "attackMove",
    side: "player",
    unitIds: playerSoldiers.map(u => u.id),
    target: { x: rivalKeep.x - 40, y: rivalKeep.y + 40 },
  })).toBe(true);

  const initialRivalTotalHp = state.units
    .filter(u => u.side === "rival")
    .reduce((sum, u) => sum + u.hp, 0);

  // Step through the march across the central frontier into combat.
  for (let sec = 0; sec < 16; sec++) {
    advanceSeconds(state, 1);
    for (const unit of state.units) {
      for (const obs of state.map.obstacles) {
        expect(distanceBetween(unit, obs)).toBeGreaterThanOrEqual(obs.radius + unit.radius - 1);
      }
    }
  }

  const remainingRivalTotalHp = state.units
    .filter(u => u.side === "rival")
    .reduce((sum, u) => sum + u.hp, 0);
  expect(remainingRivalTotalHp).toBeLessThan(initialRivalTotalHp);
});

test("idle combat units autonomously acquire nearby threats while focus-fire targets a chosen enemy", () => {
  const state = createSkirmish("autonomous-aggro", { aiEnabled: false });
  const ramp = state.map.ramps[0];
  const playerRider = state.units.find(u => u.side === "player" && u.kind === "rider")!;
  const rivalSpearman = state.units.find(u => u.side === "rival" && u.kind === "spearman")!;
  const rivalArcher = state.units.find(u => u.side === "rival" && u.kind === "archer")!;

  playerRider.x = ramp.x - 35;
  playerRider.y = ramp.y;
  playerRider.order = { type: "idle" };
  rivalSpearman.x = ramp.x + 25;
  rivalSpearman.y = ramp.y;
  rivalSpearman.order = { type: "idle" };
  rivalArcher.x = ramp.x + 75;
  rivalArcher.y = ramp.y + 18;
  rivalArcher.order = { type: "idle" };
  state.units = [playerRider, rivalSpearman, rivalArcher];

  // With units idle within aggroRadius, autonomous local target acquisition engages the nearest enemy.
  const spearmanHpBefore = rivalSpearman.hp;
  advanceSeconds(state, 1);
  expect(rivalSpearman.hp).toBeLessThan(spearmanHpBefore);

  // Issuing focus-fire on the further Archer overrides local aggro and damages the Archer.
  const archerHpBefore = rivalArcher.hp;
  expect(applyCommand(state, {
    type: "attackTarget",
    side: "player",
    unitIds: [playerRider.id],
    targetId: rivalArcher.id,
  })).toBe(true);
  advanceSeconds(state, 1.5);
  expect(rivalArcher.hp).toBeLessThan(archerHpBefore);
});

test("razing either Keep ends the Run cleanly in victory or defeat and ignores further ticks and commands", () => {
  const winRun = createSkirmish("keep-raze", { aiEnabled: false });
  const rivalKeep = winRun.buildings.find(b => b.side === "rival" && b.kind === "keep")!;
  const attackers = winRun.units.filter(u => u.side === "player" && u.kind !== "villager");
  // Place player army beside the rival Keep (clearing rival defenders to isolate Keep raze).
  winRun.units = attackers;
  for (let i = 0; i < attackers.length; i++) {
    attackers[i].x = rivalKeep.x - 56;
    attackers[i].y = rivalKeep.y - 30 + i * 20;
  }
  expect(applyCommand(winRun, {
    type: "attackTarget",
    side: "player",
    unitIds: attackers.map(u => u.id),
    targetId: rivalKeep.id,
  })).toBe(true);

  advanceSeconds(winRun, 25);
  expect(rivalKeep.hp).toBe(0);
  expect(winRun.result).toBe("victory");
  expect(winRun.victoryReason).toBe("keepRaze");
  const finishedTick = winRun.tick;
  stepSkirmish(winRun, FIXED_DT);
  expect(winRun.tick).toBe(finishedTick);
  expect(applyCommand(winRun, { type: "queue", side: "player", kind: "villager" })).toBe(false);

  const lossRun = createSkirmish("keep-raze", { aiEnabled: false });
  const playerKeep = lossRun.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  const raiders = lossRun.units.filter(u => u.side === "rival" && u.kind !== "villager");
  lossRun.units = raiders;
  for (let i = 0; i < raiders.length; i++) {
    raiders[i].x = playerKeep.x + 56;
    raiders[i].y = playerKeep.y - 30 + i * 20;
  }
  expect(applyCommand(lossRun, {
    type: "attackTarget",
    side: "rival",
    unitIds: raiders.map(u => u.id),
    targetId: playerKeep.id,
  })).toBe(true);

  advanceSeconds(lossRun, 25);
  expect(playerKeep.hp).toBe(0);
  expect(lossRun.result).toBe("defeat");
  expect(lossRun.victoryReason).toBe("keepRaze");
  expect(applyCommand(lossRun, { type: "build", side: "player", kind: "barracks" })).toBe(false);
});

test("damage dealt to a constructing building persists across build ticks", () => {
  const state = createSkirmish("construct-damage", { aiEnabled: false });
  const barracks = state.buildings.find(b => b.side === "rival" && b.kind === "barracks")!;
  expect(applyCommand(state, { type: "build", side: "rival", kind: "barracks" })).toBe(true);

  advanceSeconds(state, 0.5);

  const rider = state.units.find(u => u.side === "player" && u.kind === "rider")!;
  rider.x = barracks.x - (barracks.radius + 10);
  rider.y = barracks.y;
  rider.cooldown = 0;
  state.units = [rider];

  expect(applyCommand(state, {
    type: "attackTarget",
    side: "player",
    unitIds: [rider.id],
    targetId: barracks.id,
  })).toBe(true);

  stepSkirmish(state, FIXED_DT);
  const hpAfterHit = barracks.hp;
  stepSkirmish(state, FIXED_DT);
  expect(barracks.hp).toBeLessThanOrEqual(
    hpAfterHit + Math.ceil((BUILDING_STATS.barracks.maxHp * FIXED_DT) / BUILDING_STATS.barracks.buildTime),
  );
  // Continuing to completion preserves the prior damage rather than resetting to full HP.
  state.units = [];
  advanceSeconds(state, BUILDING_STATS.barracks.buildTime);
  expect(barracks.status).toBe("built");
  expect(barracks.hp).toBeLessThan(BUILDING_STATS.barracks.maxHp);
});

test("attack-move repaths around ridge obstacles after combat displaces a unit", () => {
  const state = createSkirmish("frontier-alpha", { aiEnabled: false });
  const spearman = state.units.find(u => u.side === "player" && u.kind === "spearman")!;
  const bait = state.units.find(u => u.side === "rival" && u.kind === "villager")!;

  spearman.x = 620;
  spearman.y = 360;
  spearman.order = { type: "idle" };
  bait.x = 555;
  bait.y = 255;
  bait.hp = 1;
  bait.order = { type: "idle" };
  state.units = [spearman, bait];

  const goal = { x: 685, y: 255 };
  expect(applyCommand(state, {
    type: "attackMove",
    side: "player",
    unitIds: [spearman.id],
    target: goal,
  })).toBe(true);

  advanceSeconds(state, 15);
  expect(state.units.map(u => u.id)).toEqual([spearman.id]);
  expect(distanceBetween(spearman, goal)).toBeLessThanOrEqual(15);
});

test("move orders onto an obstacle settle cleanly at the passable edge and resume autonomous target acquisition", () => {
  const state = createSkirmish("frontier-alpha", { aiEnabled: false });
  const spearman = state.units.find(u => u.side === "player" && u.kind === "spearman")!;
  const wood = state.map.obstacles.find(o => o.kind === "woodline")!;
  const enemy = state.units.find(u => u.side === "rival" && u.kind === "archer")!;
  enemy.x = wood.x + wood.radius + 70;
  enemy.y = wood.y;
  enemy.order = { type: "idle" };
  state.units = [spearman, enemy];

  expect(applyCommand(state, {
    type: "move",
    side: "player",
    unitIds: [spearman.id],
    target: { x: wood.x, y: wood.y },
  })).toBe(true);

  advanceSeconds(state, 12);
  expect(spearman.order.type).toBe("idle");
});

test("starting units never overlap seeded woodlines or ridges across Seeds", () => {
  for (const seed of ["seed-48", "seed-2", "frontier-alpha", "nat-19", "2026-12-14"]) {
    const state = createSkirmish(seed);
    for (const unit of state.units) {
      for (const obs of state.map.obstacles) {
        expect(distanceBetween(unit, obs), `${seed} ${unit.side} ${unit.kind} vs ${obs.kind}`)
          .toBeGreaterThanOrEqual(obs.radius + unit.radius);
      }
    }
  }
});

test("variable dt desyncs elapsed clock from movement", () => {
  const state = createSkirmish("frontier-alpha");
  stepSkirmish(state, 1);
  expect(state.elapsed).toBeCloseTo(1, 5);
});

test("advanceSeconds steps one fixed tick at a time so events hold only the last tick", { timeout: 15000 }, () => {
  const viaHelper = createSkirmish("frontier-alpha");
  advanceSeconds(viaHelper, 50);
  const perTick = createSkirmish("frontier-alpha");
  for (let i = 0; i < Math.round(50 / FIXED_DT); i++) stepSkirmish(perTick, FIXED_DT);
  expect(viaHelper).toEqual(perTick);
});

test("razing a production building refunds its queued units", () => {
  const state = createSkirmish("probe-raze", { aiEnabled: false });
  expect(applyCommand(state, { type: "build", side: "player", kind: "barracks" })).toBe(true);
  advanceSeconds(state, 3);
  const barracks = state.buildings.find(b => b.side === "player" && b.kind === "barracks")!;
  expect(barracks.status).toBe("built");
  state.sides.player.resources = { food: 500, gold: 300 };
  for (let i = 0; i < 3; i++) expect(applyCommand(state, { type: "queue", side: "player", kind: "spearman" })).toBe(true);
  const afterQueue = { ...state.sides.player.resources };
  barracks.hp = 5;
  const rider = state.units.find(u => u.side === "rival" && u.kind === "rider")!;
  rider.x = barracks.x - (barracks.radius + 10); rider.y = barracks.y; rider.cooldown = 0;
  state.units = [rider];
  expect(applyCommand(state, { type: "attackTarget", side: "rival", unitIds: [rider.id], targetId: barracks.id })).toBe(true);
  advanceSeconds(state, 3);
  expect(barracks.status).toBe("footprint");
  expect(state.sides.player.resources).toEqual({ food: afterQueue.food + 150, gold: afterQueue.gold + 45 });
});

test("mutual Keep raze in one tick is not scored as a plain defeat", () => {
  const state = createSkirmish("probe-mutual", { aiEnabled: false });
  const pk = state.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  const rk = state.buildings.find(b => b.side === "rival" && b.kind === "keep")!;
  pk.hp = 10; rk.hp = 10;
  const pAtk = state.units.find(u => u.side === "player" && u.kind === "rider")!;
  const rAtk = state.units.find(u => u.side === "rival" && u.kind === "rider")!;
  pAtk.x = rk.x - (rk.radius + 10); pAtk.y = rk.y; pAtk.cooldown = 0;
  rAtk.x = pk.x + (pk.radius + 10); rAtk.y = pk.y; rAtk.cooldown = 0;
  state.units = [pAtk, rAtk];
  applyCommand(state, { type: "attackTarget", side: "player", unitIds: [pAtk.id], targetId: rk.id });
  applyCommand(state, { type: "attackTarget", side: "rival", unitIds: [rAtk.id], targetId: pk.id });
  advanceSeconds(state, 2);
  expect(pk.hp).toBe(0);
  expect(rk.hp).toBe(0);
  expect(state.result as string).toBe("draw");
  expect(state.victoryReason).toBe("mutualKeepRaze");
});

// 300 Seeds in batches of 30, so no single test nears the 5 s timeout on a loaded host.
const mirrorBatches = Array.from({ length: 10 }, (_, batch) => batch * 30);
test.each(mirrorBatches)("clear Stable sites and exactly mirrored obstacles for Seeds probe-%i onward", first => {
  for (let s = first; s < first + 30; s++) {
    const state = createSkirmish(`probe-${s}`);
    const stable = state.buildings.find(b => b.kind === "stable" && b.side === "player")!;
    for (const other of [...state.buildings, ...state.nodes, ...state.units, ...state.map.obstacles]) {
      if (other === stable) continue;
      expect(distanceBetween(stable, other), `probe-${s} Stable next to ${other.kind}`).toBeGreaterThan(stable.radius + other.radius);
    }
    const keys = new Set(state.map.obstacles.map(o => `${o.kind}:${o.x},${o.y},${o.radius}`));
    for (const o of state.map.obstacles) {
      expect(keys.has(`${o.kind}:${WORLD_WIDTH - o.x},${WORLD_HEIGHT - o.y},${o.radius}`),
        `probe-${s} ${o.kind}@${o.x},${o.y}`).toBe(true);
    }
  }
});

test("finishing the War Forge Steel Upgrade emits a techUpgrade effect instead of a burst", () => {
  const state = createSkirmish("forge-effect", { aiEnabled: false });
  const rivalKeep = state.buildings.find(b => b.side === "rival" && b.kind === "keep")!;
  state.sides.rival.resources = { food: 400, gold: 400 };

  expect(applyCommand(state, {
    type: "buildStructure",
    side: "rival",
    kind: "forge",
    target: { x: rivalKeep.x - 160, y: rivalKeep.y + 80 },
  })).toBe(true);
  advanceSeconds(state, BUILDING_STATS.forge.buildTime + 0.1);

  const forge = state.buildings.find(b => b.side === "rival" && b.kind === "forge" && b.status === "built")!;
  expect(forge).toBeDefined();
  state.effects = [];

  expect(applyCommand(state, { type: "researchTech", side: "rival" })).toBe(true);
  let sawTechEvent = false;
  for (let i = 0; i < Math.ceil((TECH_UPGRADE_TIME + 1) / FIXED_DT); i++) {
    stepSkirmish(state, FIXED_DT);
    if (state.events.some(e => e.type === "techResearched" && e.side === "rival")) {
      sawTechEvent = true;
      break;
    }
  }
  expect(sawTechEvent).toBe(true);
  expect(state.effects.some(fx => fx.kind === "techUpgrade" && fx.x === forge.x && fx.y === forge.y)).toBe(true);
  expect(state.effects.some(fx => fx.kind === "burst")).toBe(false);
});

test("a Surrender ends the Run at once as a defeat, never a win, and ignores later ticks and commands", () => {
  const run = createSkirmish("surrender", { aiEnabled: false });
  advanceSeconds(run, 3);
  const surrenderedAt = run.elapsed;

  expect(applyCommand(run, { type: "surrender", side: "player" })).toBe(true);
  expect(run.result).toBe("defeat");
  expect(run.victoryReason).toBe("surrender");
  expect(run.events).toContainEqual({ type: "runEnded", result: "defeat", reason: "surrender" });

  stepSkirmish(run, FIXED_DT);
  expect(run.elapsed).toBe(surrenderedAt);
  expect(applyCommand(run, { type: "surrender", side: "player" })).toBe(false);
  expect(applyCommand(run, { type: "queue", side: "player", kind: "villager" })).toBe(false);

  const rivalYields = createSkirmish("surrender", { aiEnabled: false });
  expect(applyCommand(rivalYields, { type: "surrender", side: "rival" })).toBe(true);
  expect(rivalYields.result).toBe("victory");
  expect(rivalYields.victoryReason).toBe("surrender");
});

test("Sacred Muster doubles training speed with two shrines", () => {
  const state = createSkirmish("remix:hill", { aiEnabled: false });
  const keep = state.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  keep.queue.push({ kind: "villager", remaining: 5, total: 5 });
  state.shrines[0].owner = state.shrines[1].owner = "player";
  stepSkirmish(state);
  expect(keep.queue[0].remaining).toBeCloseTo(5 - 2 * FIXED_DT);
});

test("a squad visits every bend of a queued C, even at a crowded final waypoint", () => {
  for (const seed of ["frontier-alpha", "2026-12-02", "2026-12-10"]) {
    const state = createSkirmish(seed, { aiEnabled: false });
    const squad = state.units.filter(u => u.side === "player" && u.kind !== "villager");
    const unitIds = squad.map(unit => unit.id);
    const route = [[430, 570], [287, 540], [225, 350], [290, 210], [440, 160], [580, 174]];
    for (const [x, y] of route) {
      expect(applyCommand(state, { type: "attackMove", side: "player", unitIds, target: { x, y }, append: true })).toBe(true);
    }
    expect(squad.every(unit => unit.queuedOrders.length === 5)).toBe(true);
    const reached = squad.map(() => 0);
    for (let tick = 0; tick < 25 * 60 && reached.some(count => count < route.length); tick++) {
      const before = squad.map(unit => unit.order);
      stepSkirmish(state);
      squad.forEach((unit, i) => {
        const previous = before[i];
        if (previous === unit.order) return;
        if (previous.type !== "attackMove") throw new Error("Expected an attack-move leg");
        expect(distanceBetween(unit, previous.target)).toBeLessThan(26);
        reached[i]++;
      });
    }
    expect(reached).toEqual(squad.map(() => route.length));
    expect(squad.every(unit => unit.order.type === "idle")).toBe(true);
  }
});

test.each(["2026-12-02", "2026-12-21"])("a new Archer and Rider finish a queued turn beside the north ridge on %s", seed => {
  const state = createSkirmish(seed, { aiEnabled: false });
  const side = "player";
  const stable = state.buildings.find(b => b.side === side && b.kind === "stable")!;
  const range = state.buildings.find(b => b.side === side && b.kind === "range")!;
  const turn = { x: 580, y: 174 };
  for (const kind of ["range", "stable"] as const) {
    expect(applyCommand(state, { type: "build", side, kind })).toBe(true);
  }
  const flag = (buildingId: number, target: { x: number; y: number }) =>
    applyCommand(state, { type: "setRallyPoint", side, buildingId, target });
  expect(flag(stable.id, turn)).toBe(true);
  for (const rock of state.map.obstacles) {
    expect(distanceBetween(stable.rallyPoint, rock)).toBeGreaterThanOrEqual(rock.radius + UNIT_STATS.rider.radius);
  }
  flag(range.id, { x: 420, y: 510 });
  flag(stable.id, { x: 420, y: 545 });
  advanceSeconds(state, 3);
  const firstId = state.nextEntityId;
  for (const kind of ["archer", "rider"] as const) {
    expect(applyCommand(state, { type: "queue", side, kind })).toBe(true);
  }
  advanceSeconds(state, 9);
  const recruits = state.units.filter(unit => unit.id >= firstId && unit.side === side);
  expect(recruits).toHaveLength(2);
  // Isolate pathfinding from the enemy squad on the far side of the ramp.
  state.units = recruits;
  const unitIds = recruits.map(unit => unit.id);
  for (const target of [{ x: 440, y: 160 }, turn, { x: 705, y: 140 }]) {
    expect(applyCommand(state, { type: "attackMove", side, unitIds, target, append: true })).toBe(true);
  }
  advanceSeconds(state, 15);
  for (const unit of recruits) {
    expect(unit.order.type).toBe("idle");
    expect(unit.x).toBeGreaterThan(650);
  }
});

test("attack-move resumes after combat, skips a defeated target, and a fresh order replaces the route", () => {
  const state = createSkirmish("frontier-alpha", { aiEnabled: false });
  const spear = state.units.find(u => u.side === "player" && u.kind === "spearman")!;
  const rival = state.units.find(u => u.side === "rival" && u.kind === "villager")!;
  state.units = [spear, rival];
  state.map.obstacles = [];
  Object.assign(spear, { x: 320, y: 350 });
  Object.assign(rival, { x: 346, y: 350, hp: 1, order: { type: "idle" } });
  const group = { side: "player" as const, unitIds: [spear.id] };
  const first = { x: 390, y: 350 };
  const second = { x: 390, y: 200 };
  applyCommand(state, { ...group, type: "attackMove", target: first });
  applyCommand(state, { ...group, type: "attackTarget", targetId: rival.id, append: true });
  applyCommand(state, { ...group, type: "move", target: second, append: true });
  stepSkirmish(state);
  expect(rival.hp).toBeLessThanOrEqual(0);
  expect(spear.order).toMatchObject({ type: "attackMove", target: first });
  advanceSeconds(state, 1);
  expect(spear.order).toMatchObject({ type: "move", target: second });
  expect(spear.queuedOrders).toHaveLength(0);
  applyCommand(state, { ...group, type: "move", target: first, append: true });
  expect(spear.queuedOrders).toHaveLength(1);
  applyCommand(state, { ...group, type: "move", target: { x: 250, y: 300 } });
  expect(spear.queuedOrders).toHaveLength(0);
  advanceSeconds(state, 4);
  expect(spear.order.type).toBe("idle");
  expect(distanceBetween(spear, { x: 250, y: 300 })).toBeLessThan(15);
});

test("a Villager delivers the current load before taking the next order", () => {
  const state = createSkirmish("frontier-alpha", { aiEnabled: false });
  const worker = state.units.find(u => u.side === "player" && u.kind === "villager")!;
  const keep = state.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  const food = state.nodes.find(n => n.kind === "food")!;
  const gold = state.nodes.find(n => n.kind === "gold")!;
  state.units = [worker];
  Object.assign(worker, { x: keep.x, y: keep.y, carryKind: "food", carryAmount: 9 });
  worker.order = { type: "gather", nodeId: food.id, phase: "returning" };
  applyCommand(state, { side: "player", type: "gather", unitIds: [worker.id], nodeId: gold.id, append: true });
  expect(worker.carryAmount).toBe(9);
  stepSkirmish(state);
  expect(state.sides.player.resources.food).toBe(STARTING_RESOURCES.food + 9);
  expect(worker.order).toMatchObject({ type: "gather", nodeId: gold.id, phase: "toNode" });
});

test("Range and Stable train in parallel and send their recruits to separate flags", () => {
  const state = createSkirmish("frontier-alpha", { aiEnabled: false });
  const side = "player";
  const range = state.buildings.find(b => b.side === side && b.kind === "range")!;
  const stable = state.buildings.find(b => b.side === side && b.kind === "stable")!;
  const north = { x: 324, y: 236 };
  const south = { x: 485, y: 524 };
  expect(applyCommand(state, { type: "build", side, kind: "stable" })).toBe(true);
  expect(state.sides.player.resources).toEqual({ food: STARTING_RESOURCES.food - 45, gold: STARTING_RESOURCES.gold - 15 });
  advanceSeconds(state, 2.6);
  expect(applyCommand(state, { type: "queue", side, kind: "archer" })).toBe(false);
  expect(applyCommand(state, { type: "build", side, kind: "range" })).toBe(true);
  expect(applyCommand(state, { type: "setRallyPoint", side, buildingId: range.id, target: north })).toBe(true);
  expect(applyCommand(state, { type: "setRallyPoint", side, buildingId: stable.id, target: south })).toBe(true);
  advanceSeconds(state, 2.6);

  const firstId = state.nextEntityId;
  expect(applyCommand(state, { type: "queue", side, kind: "archer" })).toBe(true);
  expect(applyCommand(state, { type: "queue", side, kind: "rider" })).toBe(true);
  advanceSeconds(state, 3.6);
  expect(range.queue).toHaveLength(0);
  expect(stable.queue[0].remaining).toBeCloseTo(0.9);
  const archer = state.units.find(unit => unit.id >= firstId && unit.kind === "archer")!;
  expect(archer.order).toMatchObject({ type: "move", target: north });
  advanceSeconds(state, 1);
  const rider = state.units.find(unit => unit.id >= firstId && unit.kind === "rider")!;
  expect(rider.order).toMatchObject({ type: "move", target: south });
  advanceSeconds(state, 4);
  expect(distanceBetween(archer, north)).toBeLessThan(25);
  expect(distanceBetween(rider, south)).toBeLessThan(25);
});

test("each trainer uses its own flag at graduation and moving it leaves earlier recruits alone", () => {
  const state = createSkirmish("frontier-alpha", { aiEnabled: false });
  const side = "player";
  const keep = state.buildings.find(b => b.side === side && b.kind === "keep")!;
  const barracks = state.buildings.find(b => b.side === side && b.kind === "barracks")!;
  const range = state.buildings.find(b => b.side === side && b.kind === "range")!;
  const set = (buildingId: number, target: { x: number; y: number } | null) =>
    applyCommand(state, { type: "setRallyPoint", buildingId, side, target });
  const home = barracks.rallyPoint;
  const first = { x: 300, y: 510 };
  const second = { x: 324, y: 236 };
  const villagers = { x: 95, y: 181 };
  const archers = { x: 362, y: 460 };
  expect(set(barracks.id, first)).toBe(false);
  expect(set(state.buildings.find(b => b.side === "rival" && b.kind === "keep")!.id, first)).toBe(false);
  applyCommand(state, { type: "build", side, kind: "barracks" });
  applyCommand(state, { type: "build", side, kind: "range" });
  expect(set(barracks.id, first)).toBe(true);
  expect(set(range.id, archers)).toBe(true);
  expect(set(keep.id, villagers)).toBe(true);
  expect(keep.rallyNodeId).toBeNull();
  advanceSeconds(state, 3);
  const firstId = state.nextEntityId;
  for (const kind of ["spearman", "archer", "villager"] as const) {
    expect(applyCommand(state, { type: "queue", side, kind })).toBe(true);
  }
  advanceSeconds(state, 2);
  expect(set(barracks.id, second)).toBe(true);
  advanceSeconds(state, 2.1);
  const recruits = state.units.filter(unit => unit.side === side && unit.id >= firstId);
  expect(recruits).toHaveLength(3);
  const destinations = { spearman: second, archer: archers, villager: villagers };
  for (const [kind, target] of Object.entries(destinations)) {
    expect(recruits.find(unit => unit.kind === kind)?.order).toMatchObject({ type: "move", target });
  }
  expect(set(barracks.id, null)).toBe(true);
  expect(barracks.rallyPoint).toEqual(home);
  expect(set(keep.id, null)).toBe(true);
  expect(state.nodes.find(node => node.id === keep.rallyNodeId)?.kind).toBe("food");
  advanceSeconds(state, 6);
  for (const [kind, target] of Object.entries(destinations)) {
    const unit = recruits.find(u => u.kind === kind)!;
    expect(distanceBetween(unit, target)).toBeLessThan(25);
    expect(unit.order.type).toBe("idle");
  }
});

test("the Keep can switch from a blocked ground point back to gathering", () => {
  const state = createSkirmish("rally-gold", { aiEnabled: false });
  const keep = state.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  const rock = state.map.obstacles[0];
  const side = "player";
  expect(applyCommand(state, { type: "setRallyPoint", side, buildingId: keep.id, target: rock })).toBe(true);
  expect(distanceBetween(rock, keep.rallyPoint)).toBeGreaterThan(rock.radius);
  applyCommand(state, { type: "queue", side, kind: "villager" });
  const gold = state.nodes.find(node => node.kind === "gold")!;
  expect(applyCommand(state, { type: "setRallyNode", side, nodeId: gold.id })).toBe(true);
  advanceSeconds(state, 4.1);
  expect(state.units.at(-1)?.order).toMatchObject({ type: "gather", nodeId: gold.id });
});
