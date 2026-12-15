import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { cueFor, cues, stemFor, stems } from "./cues";
import { act, createIsland, endDay, structureRule, tickNight, type Island } from "./island";
import { dawnBoons } from "./rules";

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
  const embers = { type: "embers", raid: 0, tile: 31, routed: 1 } as const;
  expect(tick(glance)).toBe(cues.glance);
  // Embers that rout raiders outrank a volley that armor turned, and a volley that lands outranks them.
  expect(tick(glance, embers)).toBe(cues.embers);
  expect(tick(embers, volley)).toBe(cues.volley);
  expect(tick(glance, volley)).toBe(cues.volley);
  expect(tick(volley, strike)).toBe(cues.strike);
  expect(tick(strike, smash, volley)).toBe(cues.smash);
  expect(tick(smash, volley, breach)).toBe(cues.breach);
});

test("drafting a Dawn Boon sounds its own cue", () => {
  expect(cueFor({ ...ember(), events: [{ type: "draft", boon: "Long Dawn" }] })).toBe(cues.boon);
});

test("a build's cue reads the structure's aura through the Run, as act does", () => {
  // A row the BoonRule type allows: a Dawn Boon that gives the Watchtower a lantern's aura.
  const row = dawnBoons["Far Sight"];
  const before = row.structures;
  row.structures = { Watchtower: { aura: 1 } };
  try {
    const island = { ...createIsland("ember"), boons: ["Far Sight" as const], stock: { Wood: 20, Stone: 20, Relics: 0 } };
    expect(structureRule(island, "Watchtower").aura).toBe(1);
    const built = act(island, 25, "Watchtower");
    expect(built.events[0]).toMatchObject({ type: "build", structure: "Watchtower" });
    expect((built.events[0] as { cleared: number[] }).cleared.length).toBeGreaterThan(0);
    expect(cueFor(built)).toBe(cues.brazier);
  } finally {
    row.structures = before;
  }
});

test("the Day Stem plays through Daylight and a Victory, the Night Stem through Nightfall and a Defeat", () => {
  const island = ember();
  expect(stemFor(island)).toBe("day");
  expect(stemFor(endDay(island))).toBe("night");
  expect(stemFor({ ...island, phase: "Victory" })).toBe("day");
  expect(stemFor({ ...island, phase: "Defeat" })).toBe("night");
  // Vite serves `public/` at the site root, so each stem's URL names a file there.
  expect(stems).toEqual({ day: "/audio/sunset-claim/day-calm.mp3", night: "/audio/sunset-claim/night-raid.mp3" });
  for (const url of Object.values(stems)) expect(existsSync(new URL(`../../public${url}`, import.meta.url))).toBe(true);
});
