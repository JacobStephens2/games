import { expect, test } from "vitest";
import { AI_PROFILES, chooseAiTendency } from "./ai";
import {
  AI_TENDENCIES,
  type AiTendency,
  BUILDING_STATS,
  canAfford,
  FIXED_DT,
  UNIT_STATS,
} from "./rules";
import { applyCommand, createSkirmish, stepSkirmish } from "./simulation";
import { advanceSeconds } from "./test-helpers";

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
  // Give player an Archer-heavy army so Rush AI adapts by building a Stable and training Riders.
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
      queuedOrders: [],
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
  expect(adaptive.buildings.some(b => b.side === "rival" && b.kind === "stable" && b.status === "built")).toBe(true);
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
  expect(canAfford({ food: 45, gold: 15 }, BUILDING_STATS.stable.cost)).toBe(true);
  expect(canAfford({ food: 44, gold: 15 }, BUILDING_STATS.stable.cost)).toBe(false);
});

test("Tech can add a Stable outside its usual Range and Barracks plan to counter Archers", () => {
  const state = createSkirmish(findSeedForTendency("tech"));
  const archer = state.units.find(unit => unit.side === "player" && unit.kind === "archer")!;
  for (let i = 1; i <= 4; i++) {
    state.units.push({ ...archer, id: state.nextEntityId++, x: archer.x - i * 25, queuedOrders: [] });
  }
  const firstId = state.nextEntityId;
  advanceSeconds(state, 45);
  const built = state.buildings.filter(b => b.side === "rival" && b.status === "built").map(b => b.kind);
  expect(built).toEqual(expect.arrayContaining(["range", "stable", "forge"]));
  expect(state.units.some(u => u.side === "rival" && u.id >= firstId && u.kind === "rider")).toBe(true);
});

test("AI reduced to a single Villager gathers Food to recover instead of trapping its Villager on Gold", () => {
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
