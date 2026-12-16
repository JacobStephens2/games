import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { createAudioCues, type SamplePlayer } from "./audio";
import { type SimEvent, type SkirmishState } from "./rules";
import { clashHoldSeconds, isClash, samples, stemFor, takes, type Sample } from "./soundtrack";

const shrine = (owner: "player" | "rival" | null, contested = false) => ({ owner, contested });
const state = (shrines: ReturnType<typeof shrine>[], elapsed = 100, result: string | null = null) =>
  ({ shrines, elapsed, result, sides: {} }) as unknown as SkirmishState;

test("the Muster Stem plays while no Shrine clock runs and no clash is near", () => {
  expect(stemFor(state([shrine("player"), shrine(null), shrine("rival")]), -Infinity)).toBe("calm");
});

test("the Clash Stem plays while either side's Shrine victory clock runs", () => {
  expect(stemFor(state([shrine("player"), shrine("player"), shrine(null)]), -Infinity)).toBe("intense");
  expect(stemFor(state([shrine("rival"), shrine(null), shrine("rival")]), -Infinity)).toBe("intense");
  // A contested Shrine pauses the clock, so the music settles back.
  expect(stemFor(state([shrine("rival"), shrine(null), shrine("rival", true)]), -Infinity)).toBe("calm");
});

test("the Clash Stem holds for a few seconds after the last clash, then settles", () => {
  expect(stemFor(state([], 100), 100 - clashHoldSeconds + 0.5)).toBe("intense");
  expect(stemFor(state([], 100), 100 - clashHoldSeconds)).toBe("calm");
  expect(stemFor(state([shrine("player"), shrine("player")], 100, "victory"), 100)).toBe("calm");
});

test("blows, falls and a Keep under attack count as clashes; building does not", () => {
  const events: SimEvent[] = [
    { type: "combatHit", ranged: false, x: 0, y: 0 },
    { type: "unitSlain", side: "rival", kind: "spearman", x: 0, y: 0 } as SimEvent,
    { type: "keepUnderAttack", side: "player", x: 0, y: 0 },
    { type: "buildingBuilt", side: "player", kind: "barracks", x: 0, y: 0 } as SimEvent,
  ];
  expect(events.map(isClash)).toEqual([true, true, true, false]);
});

test("every stem and Sampled Cue ships in public/", () => {
  const urls = [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)];
  for (const url of urls) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
});

function rig(loaded: boolean) {
  const tones: number[] = [];
  const played: [Sample, number | undefined][] = [];
  const player: SamplePlayer = { has: () => loaded, play: (name, _fallback, options) => played.push([name, options?.volume]) };
  return { cues: createAudioCues(frequency => (tones.push(frequency), true), player), tones, played };
}

test("blows, falls, the Keep alarm and a finished building play their Sampled Cues once loaded", () => {
  const { cues, tones, played } = rig(true);
  cues.playEvents([{ type: "combatHit", ranged: false, x: 0, y: 0 }], 0);
  cues.playEvents([{ type: "combatHit", ranged: true, x: 0, y: 0 }], 1000);
  cues.playEvents([{ type: "unitSlain", side: "rival", kind: "spearman", x: 0, y: 0 } as SimEvent], 2000);
  cues.playEvents([{ type: "keepUnderAttack", side: "player", x: 0, y: 0 }], 3000);
  cues.playEvents([{ type: "buildingBuilt", side: "player", kind: "barracks", x: 0, y: 0 } as SimEvent], 4000);
  expect(played.map(([name]) => name)).toEqual(["melee-hit", "arrow-hit", "unit-slain", "keep-alarm", "building-built"]);
  expect(played[0][1]).toBeLessThan(1);
  expect(tones).toEqual([]);
});

test("before the samples load, blows and falls keep their synthesized tones; orders never sample", () => {
  const { cues, tones, played } = rig(false);
  cues.playEvents([{ type: "combatHit", ranged: false, x: 0, y: 0 }], 0);
  cues.playEvents([{ type: "unitSlain", side: "rival", kind: "spearman", x: 0, y: 0 } as SimEvent], 1000);
  cues.playOrder("queue");
  expect(tones).toEqual([195, 145, 520]);
  expect(played).toEqual([]);
});
