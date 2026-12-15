import { expect, test } from "vitest";
import { digitFor, issue, nextCraft, quote, tools, type Hand } from "./input";
import type { Night } from "./rules";
import { createNight, step } from "./simulation";

function ticks(night: Night, count: number) {
  for (let i = 0; i < count; i++) step(night);
}
const hand = (tool: Hand["tool"], craft: Hand["craft"] = "Bellows"): Hand => ({ tool, craft });
const press = (key: string, held: Partial<Parameters<typeof digitFor>[0]> = {}) =>
  ({ key, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...held });

// Seed "gold" camps the player on hex 0 and the rival on hex 36. Hex 5 is the player's Link beside the Camp.

test("the six orders answer to 1 through 6, never to a held key or a browser chord", () => {
  expect(tools.map((_, index) => digitFor(press(String(index + 1)), tools.length))).toEqual([1, 2, 3, 4, 5, 6]);
  expect(tools[digitFor(press("3"), tools.length)! - 1]).toBe("douse");
  for (const key of ["0", "7", "a", "Enter", "12"]) expect(digitFor(press(key), tools.length)).toBeNull();
  expect(digitFor(press("4"), 3)).toBeNull();
  for (const chord of ["repeat", "ctrlKey", "metaKey", "altKey"] as const) {
    expect(digitFor(press("1", { [chord]: true }), tools.length)).toBeNull();
  }
});

test("a quote carries the simulation's terms and how long the order's clock is busy", () => {
  const night = createNight("gold");
  expect(quote(night, hand("light"), 5)).toEqual({ clock: "Hearth", cost: 3, windup: 240, wait: 0, first: false });
  expect(quote(night, hand("light"), 36)).toBeNull();
  expect(quote(night, hand("forge", "Pitch"), 5)).toEqual({ clock: "Forge", cost: 10, windup: 1200, wait: 0, first: true });
  expect(issue(night, hand("light"), 5)).toBe(true);
  expect(night.sides[0].fuel).toBe(7);
  ticks(night, 300);
  // The Watchfire is lit and the Hearth clock has 7 of its 12 seconds left.
  expect(quote(night, hand("stoke"), 5)).toEqual({ clock: "Hearth", cost: 5, windup: 480, wait: 420, first: false });
  expect(issue(night, hand("stoke"), 5)).toBe(false);
  expect(quote(night, hand("flare"), 5)).toMatchObject({ clock: "Torch", cost: 2, wait: 0 });
});

test("the Guard is posted on the player's own ground and waits out its move", () => {
  const night = createNight("gold");
  expect(quote(night, hand("guard"), 36)).toBeNull();
  expect(quote(night, hand("guard"), 5)).toEqual({ clock: "Guard", cost: 0, windup: 0, wait: 0, first: false });
  expect(issue(night, hand("guard"), 5)).toBe(true);
  expect(night.sides[0].guard?.target).toBe(5);
  ticks(night, 120);
  expect(quote(night, hand("guard"), 0)?.wait).toBe(480);
  expect(issue(night, hand("guard"), 0)).toBe(false);
});

test("the Forge offers the next Craft the player has yet to build", () => {
  const night = createNight("gold");
  expect(nextCraft(night, "Bellows")).toBe("Stone Rings");
  expect(nextCraft(night, "Pitch")).toBe("Bellows");
  expect(issue(night, hand("forge", "Stone Rings"), 5)).toBe(true);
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
