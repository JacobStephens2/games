import { expect, test } from "vitest";
import { existsSync } from "node:fs";
import { cueEventFor, cueFor, cues, sampleFor, samples, stemFor, takes } from "./cues";
import { type EncounterEvent, type Tile } from "./encounter";

const at = (x: number, y: number): Tile => ({ x, y });
const attack: EncounterEvent = { type: "hit", at: at(3, 6), target: "Ram", amount: 1, cause: "attack" };
const bump: EncounterEvent = { type: "hit", at: at(3, 6), target: "Ram", amount: 1, cause: "bump" };
const relay: EncounterEvent = { type: "hit", at: at(3, 5), target: "Relay Node", amount: 1, cause: "bump" };
const down: EncounterEvent = { type: "down", id: "ram-1", unit: "Ram", at: at(3, 6), cause: "damage" };
const move: EncounterEvent = { type: "move", unit: "Vanguard", from: at(1, 4), to: at(2, 4) };

test("a command sounds one cue: its gravest event, with a Relay Node hit above all", () => {
  expect(cueFor([])).toBeNull();
  expect(cueFor([move])).toBe(cues.move);
  expect(cueFor([{ type: "deploy", at: at(5, 5) }])).toBe(cues.deploy);
  expect(cueFor([attack])).toBe(cues.hit);
  expect(cueFor([attack, bump])).toBe(cues.bump);
  expect(cueFor([attack, bump, down])).toBe(cues.down);
  expect(cueFor([attack, down, relay, bump])).toBe(cues.relay);
});

test("a cue sounds with the event that decided it", () => {
  expect(cueEventFor([])).toBe(-1);
  expect(cueEventFor([move])).toBe(0);
  expect(cueEventFor([attack, bump, down])).toBe(2);
  expect(cueEventFor([attack, down, relay, bump])).toBe(2);
  expect(cueEventFor([move, attack, bump])).toBe(2);
});

test("every cue is an audible tone", () => {
  for (const [frequency, seconds] of Object.values(cues)) {
    expect(frequency).toBeGreaterThanOrEqual(60);
    expect(frequency).toBeLessThanOrEqual(2000);
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThan(1);
  }
});

test("the Intense Stem comes in at half Grid Integrity, the last two turns, or the final Encounter", () => {
  const state = (gridIntegrity: number, turn: number, encounterNumber: number) =>
    ({ encounter: { gridIntegrity, turn }, encounterNumber }) as unknown as Parameters<typeof stemFor>[0];
  expect(stemFor(state(6, 1, 1))).toBe("calm");
  expect(stemFor(state(4, 4, 2))).toBe("calm");
  expect(stemFor(state(3, 1, 1))).toBe("intense");
  expect(stemFor(state(6, 5, 1))).toBe("intense");
  expect(stemFor(state(6, 1, 3))).toBe("intense");
});

test("every stem and Sampled Cue ships in public/", () => {
  const urls = [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)];
  for (const url of urls) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
});

test("the physical cues are sampled; selection, turns, Perks and the result stay tones", () => {
  expect([cues.deploy, cues.hit, cues.bump, cues.down, cues.relay].map(cue => sampleFor.get(cue)))
    .toEqual(["deploy", "hit", "bump", "down", "relay"]);
  for (const cue of [cues.select, cues.move, cues.undo, cues.endTurn, cues.perk, cues.victory, cues.defeat]) {
    expect(sampleFor.has(cue)).toBe(false);
  }
});
