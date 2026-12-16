import { expect, test } from "vitest";
import { existsSync } from "node:fs";
import { cueFor, cues, samples, stemFor, takes } from "./cues";
import type { Night, NightEvent } from "./rules";
import { createNight, order, step } from "./simulation";

const sound = (...events: NightEvent[]) => cueFor({ events, result: null });

test("each resolved order sounds its own cue, and a quiet step sounds nothing", () => {
  const night = createNight("gold");
  step(night);
  expect(cueFor(night)).toBeNull();
  expect(order(night, 0, { kind: "light", target: 5 })).toBe(true);
  for (let tick = 0; tick < 240; tick++) step(night);
  expect(cueFor(night)).toBe(cues.watchfire);
  expect(sound({ type: "lit", side: 0, target: 5, fire: "Bonfire" })).toBe(cues.bonfire);
  expect(sound({ type: "lit", side: 1, target: 31, fire: "Bonfire" })).toBe(cues.rivalFire);
  expect(sound({ type: "doused", side: 1, target: 5 })).toBe(cues.douse);
  expect(sound({ type: "flared", side: 0, target: 5 })).toBe(cues.flare);
  expect(sound({ type: "caught", side: 1, target: 5, fine: 2 })).toBe(cues.caught);
  expect(sound({ type: "crafted", side: 1, target: 31, craft: "Pitch" })).toBe(cues.craft);
  expect(sound({ type: "collapsed", side: 0, target: 5 })).toBe(cues.collapse);
  expect(sound({ type: "fizzled", side: 0, target: 5, kind: "light" })).toBe(cues.fizzle);
  // The rival's wasted order is the rival's business.
  expect(sound({ type: "fizzled", side: 1, target: 31, kind: "light" })).toBeNull();
});

test("a step sounds its gravest event: the Night's end, then a Feat, then the Horn", () => {
  const lit = { type: "lit", side: 0, target: 5, fire: "Watchfire" } as const;
  const doused = { type: "doused", side: 0, target: 31 } as const;
  const horn = { type: "horn", watch: 2 } as const;
  const feat = { type: "feat", side: 0, by: "12 hexes" } as const;
  const rivalFeat = { type: "feat", side: 1, by: "hills" } as const;
  expect(sound(lit, doused)).toBe(cues.douse);
  expect(sound(lit, horn)).toBe(cues.horn);
  expect(sound(horn, rivalFeat)).toBe(cues.horn);
  expect(sound(doused, rivalFeat)).toBe(cues.rivalFeat);
  expect(sound(lit, feat)).toBe(cues.feat);
  expect(sound(horn, rivalFeat, feat)).toBe(cues.hornFeat);
  // The Horn's two bells ring before the four notes of the fanfare.
  expect(cues.hornFeat.notes.map(note => note.frequency)).toEqual([392, 294, 523, 659, 784, 1047]);
  const ended = (winner: NonNullable<Night["result"]>["winner"]) =>
    cueFor({ events: [horn, feat], result: { winner, reason: "Dawn" } });
  expect(ended(0)).toBe(cues.victory);
  expect(ended(1)).toBe(cues.defeat);
  expect(ended(null)).toBe(cues.draw);
});

test("the intense stem comes in at Pre-Dawn or when either side reaches match point", () => {
  const sides = (a: number, b: number) => ({ sides: [{ feats: a }, { feats: b }] }) as unknown as Parameters<typeof stemFor>[0];
  expect(stemFor(sides(3, 3), 1)).toBe("calm");
  expect(stemFor(sides(0, 0), 3)).toBe("calm");
  expect(stemFor(sides(0, 0), 4)).toBe("intense");
  expect(stemFor(sides(4, 0), 2)).toBe("intense");
  expect(stemFor(sides(0, 4), 1)).toBe("intense");
});

test("every stem and Sampled Cue ships in public/", () => {
  const urls = [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)];
  for (const url of urls) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
});

test("each fire, the Douse, collapse and Horn have a Sampled Cue; abstract feedback stays synthesized", () => {
  expect([cues.watchfire, cues.bonfire, cues.rivalFire, cues.douse, cues.collapse, cues.horn, cues.hornFeat]
    .map(cue => "sample" in cue && cue.sample)).toEqual(["watchfire-lit", "bonfire-lit", "rival-fire", "douse", "collapse", "horn", "horn"]);
  for (const cue of [cues.tool, cues.order, cues.spark, cues.caught, cues.feat, cues.victory]) expect("sample" in cue).toBe(false);
});
