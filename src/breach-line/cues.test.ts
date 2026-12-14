import { expect, test } from "vitest";
import { cueFor, cues } from "./cues";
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

test("every cue is an audible tone", () => {
  for (const [frequency, seconds] of Object.values(cues)) {
    expect(frequency).toBeGreaterThanOrEqual(60);
    expect(frequency).toBeLessThanOrEqual(2000);
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThan(1);
  }
});
