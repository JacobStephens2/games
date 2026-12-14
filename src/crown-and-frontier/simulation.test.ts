import { expect, test } from "vitest";
import { AI_PROFILES, chooseAiTendency } from "./ai";
import {
  AI_TENDENCIES,
  type AiTendency,
  BUILDING_STATS,
  canAfford,
  distanceBetween,
  FIXED_DT,
  MAX_QUEUE_LENGTH,
  SHRINE_CAPTURE_TIME,
  shrineDisplayState,
  SHRINE_VICTORY_SECONDS,
  STARTING_RESOURCES,
  UNIT_STATS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "./rules";
import { applyCommand, createSkirmish, stepSkirmish } from "./simulation";

function advanceSeconds(state: ReturnType<typeof createSkirmish>, seconds: number) {
  const ticks = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < ticks; i++) stepSkirmish(state, FIXED_DT);
}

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

  for (const kind of ["barracks", "rangeStable"] as const) {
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

test("builds Barracks and Range-Stable on footprints, runs unit production queues, and auto-rallies new Villagers", () => {
  const state = createSkirmish("production-check");
  const keep = state.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  const barracks = state.buildings.find(b => b.side === "player" && b.kind === "barracks")!;
  const rangeStable = state.buildings.find(b => b.side === "player" && b.kind === "rangeStable")!;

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

  // Construct Barracks and Range-Stable on their footprints.
  expect(applyCommand(state, { type: "build", side: "player", kind: "barracks" })).toBe(true);
  expect(applyCommand(state, { type: "build", side: "player", kind: "rangeStable" })).toBe(true);
  expect(barracks.status).toBe("building");
  expect(rangeStable.status).toBe("building");
  // Duplicate build while already constructing is rejected.
  expect(applyCommand(state, { type: "build", side: "player", kind: "barracks" })).toBe(false);

  advanceSeconds(state, BUILDING_STATS.rangeStable.buildTime + 0.1);
  expect(barracks.status).toBe("built");
  expect(barracks.hp).toBe(BUILDING_STATS.barracks.maxHp);
  expect(rangeStable.status).toBe("built");
  expect(rangeStable.hp).toBe(BUILDING_STATS.rangeStable.maxHp);

  // Finish Villager training and confirm auto-rally onto the Keep's rallied Gold node.
  const villagersBefore = state.units.filter(u => u.side === "player" && u.kind === "villager").length;
  advanceSeconds(state, 2);
  const villagersAfter = state.units.filter(u => u.side === "player" && u.kind === "villager");
  expect(villagersAfter).toHaveLength(villagersBefore + 1);
  const newest = villagersAfter[villagersAfter.length - 1];
  expect(newest.order).toEqual({ type: "gather", nodeId: homeGold.id, phase: "toNode" });

  // Give ample resources and queue Spearman, Archer, Rider; confirm queue cap enforcement.
  state.sides.player.resources = { food: 600, gold: 400 };
  expect(applyCommand(state, { type: "queue", side: "player", kind: "spearman" })).toBe(true);
  expect(applyCommand(state, { type: "queue", side: "player", kind: "archer" })).toBe(true);
  expect(applyCommand(state, { type: "queue", side: "player", kind: "rider" })).toBe(true);
  expect(barracks.queue.map(item => item.kind)).toEqual(["spearman"]);
  expect(rangeStable.queue.map(item => item.kind)).toEqual(["archer", "rider"]);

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

function findSeedForTendency(target: AiTendency): string {
  for (let i = 1; i <= 200; i++) {
    const candidate = `ai-seed-${i}`;
    if (chooseAiTendency(candidate) === target) return candidate;
  }
  throw new Error(`No seed produced tendency ${target}`);
}

test("seeded AI selects Rush, Boom, or Tech deterministically and replays identically under fixed Seeds", { timeout: 15000 }, () => {
  const byTendency: Record<AiTendency, string> = {
    rush: findSeedForTendency("rush"),
    boom: findSeedForTendency("boom"),
    tech: findSeedForTendency("tech"),
  };

  for (const tendency of AI_TENDENCIES) {
    const seed = byTendency[tendency];
    expect(chooseAiTendency(seed)).toBe(tendency);

    const a = createSkirmish(seed);
    const b = createSkirmish(seed);
    expect(a.ai.tendency).toBe(tendency);
    expect(b.ai.tendency).toBe(tendency);

    advanceSeconds(a, 50);
    advanceSeconds(b, 50);

    expect(a.sides.rival).toEqual(b.sides.rival);
    expect(a.buildings).toEqual(b.buildings);
    expect(a.shrines).toEqual(b.shrines);
    expect(a.units.map(u => ({ kind: u.kind, side: u.side, x: Math.round(u.x), y: Math.round(u.y), hp: Math.round(u.hp) })))
      .toEqual(b.units.map(u => ({ kind: u.kind, side: u.side, x: Math.round(u.x), y: Math.round(u.y), hp: Math.round(u.hp) })));
  }
});

test("Rush, Boom, and Tech AI tendencies build distinct signature structures and readable army tells", () => {
  const rushSeed = findSeedForTendency("rush");
  const boomSeed = findSeedForTendency("boom");
  const techSeed = findSeedForTendency("tech");

  const rush = createSkirmish(rushSeed);
  const boom = createSkirmish(boomSeed);
  const tech = createSkirmish(techSeed);

  // Remove player units in this comparison so rival build choices stay unperturbed by early clashes.
  for (const s of [rush, boom, tech]) {
    s.units = s.units.filter(u => u.side === "rival");
  }

  advanceSeconds(rush, 55);
  advanceSeconds(boom, 55);
  advanceSeconds(tech, 55);

  // Signature readable structures for each tendency.
  expect(rush.buildings.some(b => b.side === "rival" && b.kind === AI_PROFILES.rush.signatureBuilding && b.status !== "footprint")).toBe(true);
  expect(boom.buildings.some(b => b.side === "rival" && b.kind === AI_PROFILES.boom.signatureBuilding && b.status !== "footprint")).toBe(true);
  expect(tech.buildings.some(b => b.side === "rival" && b.kind === AI_PROFILES.tech.signatureBuilding && b.status !== "footprint")).toBe(true);
  expect(rush.ai.scouted).toBe(true);
  expect(boom.ai.scouted).toBe(true);
  expect(tech.ai.scouted).toBe(true);

  const countRival = (s: ReturnType<typeof createSkirmish>, kind: keyof typeof UNIT_STATS) =>
    s.units.filter(u => u.side === "rival" && u.kind === kind).length;

  // Boom trains clearly more Villagers than Rush and fields Riders.
  expect(countRival(boom, "villager")).toBeGreaterThan(countRival(rush, "villager"));
  expect(countRival(boom, "rider")).toBeGreaterThanOrEqual(2);

  // Rush floods Spearmen early from Barracks + Forward Barracks.
  expect(countRival(rush, "spearman")).toBeGreaterThanOrEqual(4);

  // Tech builds War Forge, researches steel upgrade, and masses Archers.
  expect(tech.sides.rival.upgradeTier).toBe(1);
  expect(countRival(tech, "archer")).toBeGreaterThanOrEqual(3);
});

test("seeded AI adapts unit mix against a skewed player army and decisively wins an uncontested skirmish", { timeout: 15000 }, () => {
  const rushSeed = findSeedForTendency("rush");
  const baseline = createSkirmish(rushSeed);
  const adaptive = createSkirmish(rushSeed);
  // Give player an Archer-heavy army so Rush AI adapts by building Range-Stable and training Riders.
  const playerKeep = adaptive.buildings.find(b => b.side === "player" && b.kind === "keep")!;
  for (let i = 0; i < 6; i++) {
    adaptive.units.push({
      id: adaptive.nextEntityId++,
      side: "player",
      kind: "archer",
      x: playerKeep.x + 120 + (i % 3) * 24,
      y: playerKeep.y - 60 + Math.floor(i / 3) * 24,
      facing: 0,
      radius: UNIT_STATS.archer.radius,
      hp: UNIT_STATS.archer.maxHp,
      maxHp: UNIT_STATS.archer.maxHp,
      cooldown: 0,
      carryKind: null,
      carryAmount: 0,
      order: { type: "idle" },
      hitFlash: 0,
    });
  }
  const seenAdaptiveRiders = new Set<number>();
  const seenBaselineRiders = new Set<number>();
  for (let sec = 0; sec < 60; sec++) {
    advanceSeconds(adaptive, 1);
    advanceSeconds(baseline, 1);
    for (const u of adaptive.units) {
      if (u.side === "rival" && u.kind === "rider") seenAdaptiveRiders.add(u.id);
    }
    for (const u of baseline.units) {
      if (u.side === "rival" && u.kind === "rider") seenBaselineRiders.add(u.id);
    }
  }
  expect(adaptive.buildings.some(b => b.side === "rival" && b.kind === "rangeStable" && b.status === "built")).toBe(true);
  expect(seenAdaptiveRiders.size).toBeGreaterThanOrEqual(3);
  expect(seenAdaptiveRiders.size).toBeGreaterThan(seenBaselineRiders.size);

  // Against an idle player, every AI tendency decisively finishes the Run within 4 minutes.
  for (const tendency of AI_TENDENCIES) {
    const skirmish = createSkirmish(findSeedForTendency(tendency));
    advanceSeconds(skirmish, 240);
    expect(skirmish.result, `AI ${tendency} should win against an idle player`).toBe("defeat");
    expect(["sacredShrines", "keepRaze"]).toContain(skirmish.victoryReason);
  }

  // Verify shared affordability helper matches rules.
  expect(canAfford({ food: 60, gold: 25 }, BUILDING_STATS.rangeStable.cost)).toBe(true);
  expect(canAfford({ food: 59, gold: 25 }, BUILDING_STATS.rangeStable.cost)).toBe(false);
});

test("AI reduced to a single Villager gathers Food to recover instead of trapping its worker on Gold", () => {
  const rushSeed = findSeedForTendency("rush");
  const state = createSkirmish(rushSeed);
  const lone = state.units.find(u => u.side === "rival" && u.kind === "villager")!;
  lone.order = { type: "idle" };
  state.units = [lone];
  state.sides.rival.resources = { food: 20, gold: 200 };

  advanceSeconds(state, 30);
  const villagers = state.units.filter(u => u.side === "rival" && u.kind === "villager").length;
  expect(state.sides.rival.resources.food > 20 || villagers > 1).toBe(true);
});

test("Tech AI replaces raided Villagers instead of freezing macro while saving for Steel Upgrade", () => {
  const techSeed = findSeedForTendency("tech");
  const state = createSkirmish(techSeed);
  for (let i = 0; i < 600; i++) {
    stepSkirmish(state, FIXED_DT);
    if (state.buildings.some(b => b.side === "rival" && b.kind === "forge" && b.status === "built")) break;
  }
  state.units = state.units.filter(u => !(u.side === "rival" && u.kind === "villager"));
  const rivalKeep = state.buildings.find(b => b.side === "rival" && b.kind === "keep")!;
  rivalKeep.queue = [];
  state.sides.rival.resources = { food: 100, gold: 50 };
  state.sides.rival.upgrading = false;
  state.sides.rival.upgradeTier = 0;

  advanceSeconds(state, 20);
  const villagers = state.units.filter(u => u.side === "rival" && u.kind === "villager").length;
  expect(villagers > 0 || rivalKeep.queue.length > 0).toBe(true);
});

test("rival AI commands do not emit player-click visual confirmation markers onto the battlefield", () => {
  const state = createSkirmish("frontier-alpha");
  let markers = 0;
  for (let i = 0; i < 60 * 20; i++) {
    stepSkirmish(state, FIXED_DT);
    for (const fx of state.effects) {
      if (fx.age <= FIXED_DT + 1e-6 && ["move", "attackMove", "attackTarget", "gather"].includes(fx.kind)) {
        markers++;
      }
    }
  }
  expect(markers).toBe(0);

  // Player commands still emit visual confirmation markers.
  const fresh = createSkirmish("frontier-alpha");
  const playerUnit = fresh.units.find(u => u.side === "player" && u.kind !== "villager")!;
  expect(applyCommand(fresh, {
    type: "move",
    side: "player",
    unitIds: [playerUnit.id],
    target: { x: 400, y: 400 },
  })).toBe(true);
  expect(fresh.effects.some(fx => fx.kind === "move")).toBe(true);
});

test("every obstacle has an exactly mirrored partner across Seeds", () => {
  for (let s = 0; s < 300; s++) {
    const state = createSkirmish(`probe-${s}`);
    const keys = new Set(state.map.obstacles.map(o => `${o.kind}:${o.x},${o.y},${o.radius}`));
    for (const o of state.map.obstacles) {
      expect(keys.has(`${o.kind}:${WORLD_WIDTH - o.x},${WORLD_HEIGHT - o.y},${o.radius}`),
        `probe-${s} ${o.kind}@${o.x},${o.y}`).toBe(true);
    }
  }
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
