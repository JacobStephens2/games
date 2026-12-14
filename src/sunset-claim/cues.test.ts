import { expect, test } from "vitest";
import { cueFor, cues } from "./cues";
import { act, createIsland, endDay, tickNight, type Island } from "./island";

// Seed "ember": Relic Shrine north of the Campfire (17), Quarry west (23), Meadow east (25), Forest south (31).
const ember = () => createIsland("ember");

test("each Daylight action sounds for what it found or made", () => {
  const island = ember();
  expect(cueFor(act(island, 10, "Gather"))).toBe(cues.explore);
  expect(cueFor(act(island, 31, "Gather"))).toBe(cues.wood);
  expect(cueFor(act(island, 23, "Gather"))).toBe(cues.stone);
  expect(cueFor(act(island, 17, "Gather"))).toBe(cues.relic);
  const stocked = { ...island, stock: { Wood: 9, Stone: 9, Relics: 0 } };
  expect(cueFor(act(stocked, 25, "Palisade"))).toBe(cues.build);
  expect(cueFor(act(stocked, 25, "Brazier"))).toBe(cues.brazier);
  expect(cueFor(endDay(island))).toBe(cues.nightfall);
  expect(cueFor({ ...island, events: [{ type: "dawn" }] })).toBe(cues.dawn);
});

test("a Night tick sounds its gravest event, and a quiet march sounds nothing", () => {
  const night = endDay(ember());
  expect(cueFor(tickNight(night))).toBeNull();
  const tick = (...events: Island["events"]) => cueFor({ ...night, events });
  const glance = { type: "volley", watchtower: 25, raid: 0, tile: 31, routed: 0, lit: false } as const;
  const volley = { ...glance, routed: 1 };
  const strike = { type: "strike", raid: 0, tile: 31, structure: "Palisade", broke: false } as const;
  const smash = { ...strike, broke: true };
  const breach = { type: "breach", raid: 0, damage: 1 } as const;
  expect(tick(glance)).toBe(cues.glance);
  expect(tick(glance, volley)).toBe(cues.volley);
  expect(tick(volley, strike)).toBe(cues.strike);
  expect(tick(strike, smash, volley)).toBe(cues.smash);
  expect(tick(smash, volley, breach)).toBe(cues.breach);
});
