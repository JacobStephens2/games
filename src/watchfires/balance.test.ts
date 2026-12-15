import { expect, test } from "vitest";
import { createBot, strategies } from "./bots";
import { createNight, step } from "./simulation";

test("side-swapped Nights stay contested past Watch 1 and reward counterplay over banking", () => {
  const wins = strategies.map(() => strategies.map(() => 0));
  const seeds = Array.from({ length: 6 }, (_, i) => `watchfires-${i}`);
  let shortest = Infinity;
  let biggestLead = 0;
  for (const seed of seeds) {
    for (const [west, left] of strategies.entries()) {
      for (const [east, right] of strategies.entries()) {
        if (west === east) continue;
        const night = createNight(seed);
        const a = createBot(seed, 0, left);
        const b = createBot(seed, 1, right);
        while (!night.result && night.tick < 21600) {
          a.play(night);
          b.play(night);
          step(night);
          if (night.tick === 5400 && left !== "Banked Night" && right !== "Banked Night") {
            biggestLead = Math.max(biggestLead, Math.abs(night.sides[0].feats - night.sides[1].feats));
          }
        }
        expect(night.result, `${seed}: ${left} vs ${right}`).not.toBeNull();
        shortest = Math.min(shortest, night.tick);
        if (night.result?.winner === 0) wins[west][east]++;
        if (night.result?.winner === 1) wins[east][west]++;
      }
    }
  }

  expect(shortest).toBeGreaterThan(5400);
  expect(biggestLead).toBeLessThan(4);
  const bank = strategies.indexOf("Banked Night");
  for (const [i, style] of strategies.entries()) {
    if (i === bank) continue;
    expect(wins[i][bank], style).toBeGreaterThan(seeds.length);
    expect(wins.some((row, j) => row[i] > wins[i][j]), `${style} needs a counter`).toBe(true);
    expect(wins.some((row, j) => j !== bank && row[i] < wins[i][j]), `${style} needs a winning matchup`).toBe(true);
  }
}, 60_000);
