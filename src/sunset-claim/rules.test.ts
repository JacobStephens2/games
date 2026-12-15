import { expect, test } from "vitest";
import { dawnBoons } from "./rules";

// A Dawn Boon's effect is the sentence the draft shows. Tie each number in it to the amount its row adds,
// so a balance change in rules.ts cannot leave the draft promising the old number.
const { "Long Dawn": dawn, "Ironbound Stakes": stakes, "Far Sight": sight, "Ember Splash": embers } = dawnBoons;
const { "Rich Harvest": harvest, "Banked Coals": coals } = dawnBoons;

test.each([
  ["Long Dawn", `gives ${dawn.daylight} more action`],
  ["Ironbound Stakes", `stands ${stakes.structures?.Palisade?.health} more strike`],
  ["Far Sight", `volleys ${sight.structures?.Watchtower?.range} tile further`],
  ["Ember Splash", `rout ${embers.structures?.Brazier?.splash} raider of every raid`],
  ["Rich Harvest", `${harvest.harvest?.Wood} more Wood`],
  ["Rich Harvest", `${harvest.harvest?.Stone} more Stone`],
  ["Banked Coals", `holds ${coals.campfire} more health`],
] as const)("%s says it %s", (boon, phrase) => {
  expect(phrase).not.toContain("undefined");
  expect(dawnBoons[boon].effect).toContain(phrase);
});

test("Salvage's promise that a broken structure returns its Wood and Stone is switched on", () => {
  expect(dawnBoons.Salvage.effect).toBe("A structure raiders break returns its Wood and Stone.");
  expect(dawnBoons.Salvage.salvage).toBe(true);
});
