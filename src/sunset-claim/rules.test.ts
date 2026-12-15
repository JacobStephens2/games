import { expect, test } from "vitest";
import { boonNames, dawnBoons, type BoonRule } from "./rules";

/** Every amount a Dawn Boon's row adds, in the order its effect reads them. */
const amounts = ({ daylight, campfire, harvest = {}, structures = {} }: BoonRule) => [
  ...[daylight, campfire].filter(amount => amount !== undefined),
  ...Object.values(harvest),
  ...Object.values(structures).flatMap(stats => Object.values(stats)),
];

// A Dawn Boon's effect is the sentence the draft shows. Tie every number in it to the amounts its row adds,
// so a balance change in rules.ts cannot leave the draft promising the old number.
test.each(boonNames)("%s's effect promises exactly the amounts its row adds", boon => {
  const promised = (dawnBoons[boon].effect.match(/\d+/g) ?? []).map(Number);
  expect(promised).toEqual(amounts(dawnBoons[boon]));
});

test("Salvage's promise that a broken structure returns its Wood and Stone is switched on", () => {
  expect(dawnBoons.Salvage.salvage).toBe(true);
});
