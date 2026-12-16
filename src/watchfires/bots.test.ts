import { expect, test } from "vitest";
import { createStepper } from "../kit/timestep";
import { createBot, strategies, temperaments } from "./bots";
import { createRidge } from "./ridge";
import { second, watchSeconds } from "./rules";
import { createNight, order, step } from "./simulation";

// One Seed per slot, using the indices drawn before the Temperament rename (#143).
test.each([
  ["camp", 0, "Sprawl"],
  ["dusk", 1, "Bonfires"],
  ["ridge", 2, "Night Raid"],
  ["smoke", 3, "The Spike"],
  ["ember", 4, "Banked Night"],
  ["gold", 5, "The Mirror"],
] as const)("Seed %s hides its Temperament and reveals the same slot after the Night", (seed, slot, expected) => {
  const night = createNight(seed);
  const rival = createBot(seed, 1);
  expect(rival.temperament(night)).toBeNull();
  for (const choice of temperaments) {
    expect(createBot(seed, 1, choice).temperament(night)).toBe(choice);
  }
  for (let tick = 0; tick < 4 * watchSeconds * second; tick++) step(night);
  const choice = rival.temperament(night);
  expect(choice).toBe(expected);
  expect(choice).toBe(temperaments[slot]);
  expect(createBot(seed, 1).temperament(night)).toBe(choice);
});

test("the five Temperaments make distinct commitments against the same opening", () => {
  const openings = strategies.map(choice => {
    const night = createNight("gold");
    const bot = createBot("gold", 1, choice);
    order(night, 0, { kind: "light", target: 5 });
    const commitments = new Set<string>();
    for (let tick = 0; tick < 60 * 60; tick++) {
      if (tick === 720) order(night, 0, { kind: "light", target: 11 });
      bot.play(night);
      for (const { tell } of Object.values(night.sides[1].clocks)) {
        if (tell) commitments.add(tell.kind);
      }
      step(night);
    }
    return { commitments, controlled: night.sides[1].controlled };
  });
  const [sprawl, tall, raid, spike, bank] = openings;
  expect(sprawl.controlled).toBeGreaterThanOrEqual(12);
  expect(tall.commitments.has("stoke")).toBe(true);
  expect(raid.commitments.has("douse")).toBe(true);
  expect(spike.commitments.has("Bellows")).toBe(true);
  // Banked Night plays thin before Watch 4: Watchfires for its Link, and nothing else (#154).
  expect([...bank.commitments]).toEqual(["light"]);
  expect(bank.controlled).toBeLessThan(sprawl.controlled);
  expect(new Set(openings.map(opening => [...opening.commitments].join())).size).toBe(5);
});

test("The Mirror reads a public Forge tell and cuts its site before completion", () => {
  const night = createNight("gold");
  order(night, 0, { kind: "light", target: 5 });
  for (let i = 0; i < 24 * 60; i++) step(night);
  expect(order(night, 0, { kind: "Pitch", target: 11 })).toBe(true);
  createBot("gold", 1, "The Mirror").play(night);
  expect(night.sides[1].clocks.Torch.tell).toMatchObject({ kind: "douse", target: 11 });
  for (let i = 0; i < 20 * 60; i++) step(night);
  expect(night.hexes[11].craft).toBeNull();
});

test("identical Seed and orders replay the same Night across frame rates", () => {
  function replay(hz: number) {
    const night = createNight("gold");
    const rival = createBot("gold", 1, "The Mirror");
    const frame = createStepper(() => {
      if (night.tick === 0) order(night, 0, { kind: "light", target: 5 });
      if (night.tick === 720) order(night, 0, { kind: "light", target: 11 });
      if (night.tick === 1800) order(night, 0, { kind: "Pitch", target: 5 });
      rival.play(night);
      step(night);
    });
    for (let i = 0; i < hz * 90; i++) frame(1 / hz);
    return night;
  }
  const baseline = replay(60);
  expect(baseline.tick).toBe(5400);
  expect(baseline.hexes[5].craft?.kind).toBe("Pitch");
  expect(replay(144)).toEqual(baseline);
});

test("a bot's First Spark is a seeded pick from its own side's Camp candidates", () => {
  const picks = new Set<number>();
  for (const seed of ["dusk", "gold", "ash", "smoke", "dawn", "ember"]) {
    const { candidates } = createRidge(seed);
    const east = createBot(seed, 1).firstSpark(candidates[1]);
    expect(candidates[1]).toContain(east);
    expect(createBot(seed, 1, "Night Raid").firstSpark(candidates[1])).toBe(east);
    expect(candidates[0]).toContain(createBot(seed, 0).firstSpark(candidates[0]));
    // Mirrored candidates share an index, so the pick's place on the ridge shows how the Seed spreads it.
    picks.add(candidates[1].indexOf(east));
    expect(() => createNight(seed, [candidates[0][0], east])).not.toThrow();
  }
  expect(picks.size).toBeGreaterThan(1);
});

test("Banked Night posts its Guard and lights in Watch 1, yet banks far more Fuel than the others (#154)", () => {
  const spentBeforeWatch4 = (choice: (typeof strategies)[number], seed: string) => {
    const night = createNight(seed);
    const bot = createBot(seed, 1, choice);
    let spent = 0, guarded = false, lit = false;
    while (!night.result && night.tick < 3 * 90 * 60) {
      const before = night.sides[1].fuel;
      bot.play(night);
      spent += Math.max(0, before - night.sides[1].fuel);
      guarded ||= night.sides[1].guard !== null && night.tick < 90 * 60;
      lit ||= night.sides[1].clocks.Hearth.tell !== null && night.tick < 90 * 60;
      step(night);
    }
    return { spent, guarded, lit };
  };
  for (const seed of ["2026-12-15", "gold", "watchfires-3"]) {
    const bank = spentBeforeWatch4("Banked Night", seed);
    expect(bank.guarded, seed).toBe(true);
    expect(bank.lit, seed).toBe(true);
    for (const choice of strategies.filter(other => other !== "Banked Night")) {
      expect(bank.spent, `${seed}: Banked Night vs ${choice}`).toBeLessThan(spentBeforeWatch4(choice, seed).spent / 2);
    }
  }
});
