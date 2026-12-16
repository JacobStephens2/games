import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  charSeconds, flarePushMultiplier, flareSeconds, graceSeconds, guardSeconds, pitchFlareSeconds, second, watchSeconds,
} from "./rules";
import { createNight, order, preview, step } from "./simulation";

// The How to play list is static HTML. Tie each number in it to the rule it describes,
// so a balance change cannot leave the page teaching the old numbers.
const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");

test.each([
  `four ${watchSeconds}-second <b>Watches</b>`,
  `leave it Charred for ${charSeconds}s`,
  `cut from its Camp for ${graceSeconds}s collapses`,
  `He moves every ${guardSeconds}s`,
])("How to play says %s", phrase => {
  expect(page).toContain(phrase);
});

test("How to play gives Flare's Fuel cost, wind-up, push and durations", () => {
  const night = createNight("gold");
  const target = 5;
  const light = { kind: "light", target } as const;
  const lightTerms = preview(night, 0, light);
  if ("refused" in lightTerms) throw new Error(`Light refused: ${lightTerms.refused}`);
  expect(order(night, 0, light)).toBe(true);
  for (let tick = 0; tick < lightTerms.windup; tick++) step(night);

  const flare = preview(night, 0, { kind: "flare", target });
  if ("refused" in flare) throw new Error(`Flare refused: ${flare.refused}`);

  expect(page).toContain(
    `<b>Flare</b> spends ${flare.cost} Fuel on one of your Watchfires and winds up for ${flare.windup / second} seconds ` +
    `before doubling its push on neighboring hexes for ${flareSeconds} seconds ` +
    `(${pitchFlareSeconds} seconds with a linked Pitch).`,
  );
  expect(flarePushMultiplier).toBe(2);
});

test("the player guide and glossary describe Push as claim strength", () => {
  const glossary = readFileSync(new URL("./GLOSSARY.md", import.meta.url), "utf8");
  expect(page).toContain("Push is how strongly a fire claims its hex and its neighbors.");
  expect(glossary).toContain("**Push**:\nHow strongly a fire claims its hex and its neighbors.");
});
