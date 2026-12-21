import { expect, test } from "vitest";
import { digitFor, issue, nextCraft, quote, tools, type Hand } from "./input";
import type { Night } from "./rules";
import { createNight, step } from "./simulation";

function ticks(night: Night, count: number) {
  for (let i = 0; i < count; i++) step(night);
}
const hand = (tool: Hand["tool"], craft: Hand["craft"] = "Bellows"): Hand => ({ tool, craft });
// Seed "gold" camps the player on hex 0 and the rival on hex 36. Hex 5 is the player's Link beside the Camp.

test("the six orders answer to 1 through 6", () => {
  expect(tools.map((_, index) => digitFor(String(index + 1), tools.length))).toEqual([1, 2, 3, 4, 5, 6]);
  expect(tools[digitFor("3", tools.length)! - 1]).toBe("douse");
  for (const key of ["0", "7", "a", "Enter", "12"]) expect(digitFor(key, tools.length)).toBeNull();
  expect(digitFor("4", 3)).toBeNull();
});

test("the Forge quotes and issues the selected Craft on the player's hex", () => {
  const night = createNight("gold");
  night.hexes[31].craft = { kind: "Pitch", side: 1, dark: false };
  const selected = hand("forge", "Pitch");
  const quoted = quote(night, selected, 5);
  expect(quoted).toMatchObject({ clock: "Forge", first: false, readiness: "ready" });
  expect(issue(night, selected, 5)).toEqual(quoted);
  ticks(night, 1200);
  expect(night.hexes[5].craft).toMatchObject({ kind: "Pitch", side: 0 });
});

test("the Forge offers the next Craft the player has yet to build", () => {
  const night = createNight("gold");
  expect(nextCraft(night, "Bellows")).toBe("Stone Rings");
  expect(nextCraft(night, "Pitch")).toBe("Bellows");
  expect(issue(night, hand("forge", "Stone Rings"), 5)).toMatchObject({ readiness: "ready" });
  ticks(night, 1200);
  expect(nextCraft(night, "Bellows")).toBe("Pitch");
  expect(nextCraft(night, "Stone Rings")).toBe("Pitch");
  // The rival's Crafts never narrow the player's choice.
  night.hexes[31].craft = { kind: "Pitch", side: 1, dark: false };
  expect(nextCraft(night, "Bellows")).toBe("Pitch");
  night.hexes[1].craft = { kind: "Pitch", side: 0, dark: false };
  night.hexes[4].craft = { kind: "Bellows", side: 0, dark: false };
  expect(nextCraft(night, "Pitch")).toBe("Pitch");
});
