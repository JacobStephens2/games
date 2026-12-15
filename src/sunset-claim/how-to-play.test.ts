import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { draftSize, fullDaylight, harvests, nightCount, raiders, structures } from "./rules";

// The How to play list is static HTML. Tie each number in it to the rule it describes,
// so a balance change in rules.ts cannot leave the page teaching the old numbers.
const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const words = ["zero", "one", "two", "three", "four"];
const { Palisade, Watchtower, Brazier } = structures;
const lit = (2 * Brazier.aura + 1) ** 2 - 1;

test.each([
  `through ${nightCount} Nights`,
  `gives ${fullDaylight} actions`,
  `for ${harvests.Forest!.amount} Wood`,
  `for ${harvests.Quarry!.amount} Stone`,
  `stands ${words[Palisade.health / raiders.Skirmisher.strike]} Skirmisher strikes`,
  `within ${Watchtower.range} tiles`,
  `the ${lit} tiles around it`,
  `volleys rout ${Watchtower.volley + Brazier.empower}`,
  `cover ${raiders.Skirmisher.speed} tiles a tick`,
  // Every Night but the last ends on a draft.
  `each of the first ${words[nightCount - 1]} Nights`,
  `draft 1 of ${draftSize} Dawn Boons`,
])("How to play says %s", phrase => {
  expect(page).toContain(phrase);
});

test("How to play's claim that a Ram smashes a Palisade in one strike holds", () => {
  expect(page).toContain("A Ram smashes it in one");
  expect(raiders.Ram.strike).toBeGreaterThanOrEqual(Palisade.health);
});
