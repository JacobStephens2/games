import { expect, test } from "vitest";
import { featNews, orderHelp } from "./describe";
import { tools } from "./input";
import {
  charSeconds, flarePushMultiplier, flareSeconds, flareWindupSeconds, graceSeconds, guardSeconds, pitchFlareSeconds,
  preDawnHearthMultiplier, second, watchSeconds, winningFeats, type Milestone,
} from "./rules";
import { createNight, order, postGuard, preview, step } from "./simulation";

// Each order button's popover restates rule numbers. Tie them to the simulation, so a balance change
// cannot leave a popover teaching the old numbers.

test("every order has a popover that names its Avenue or the Guard", () => {
  expect(Object.keys(orderHelp)).toEqual([...tools]);
  expect(orderHelp.light).toMatch(/^Hearth: /);
  expect(orderHelp.stoke).toMatch(/^Hearth: /);
  expect(orderHelp.douse).toMatch(/^Torch: /);
  expect(orderHelp.flare).toMatch(/^Torch: /);
  expect(orderHelp.forge).toMatch(/^Forge: /);
  expect(orderHelp.guard).toMatch(/^Guard: /);
});

test("Light and Stoke say Pre-Dawn doubles Hearth costs, as the simulation prices them", () => {
  const night = createNight("gold");
  const light = { kind: "light", target: 5 } as const;
  const dusk = preview(night, 0, light);
  night.tick = 3 * watchSeconds * second;
  const preDawn = preview(night, 0, light);
  if ("refused" in dusk || "refused" in preDawn) throw new Error("Light refused");
  expect(preDawn.cost / dusk.cost).toBe(preDawnHearthMultiplier);
  expect(preDawnHearthMultiplier).toBe(2);
  for (const help of [orderHelp.light, orderHelp.stoke]) {
    expect(help).toContain("In Pre-Dawn (Watch 4) Hearth orders cost double.");
  }
});

test("Light and Stoke name the Hearth milestones that earn Feats", () => {
  const milestones: Milestone[] = ["12 hexes", "18 hexes", "2 Bonfires", "4 Bonfires"];
  expect(orderHelp.light).toContain(`${milestones[0].split(" ")[0]} and ${milestones[1]} each earn a Feat`);
  expect(orderHelp.stoke).toContain(`${milestones[2].split(" ")[0]} and ${milestones[3]} each earn a Feat`);
  expect(orderHelp.stoke).toContain(`cut from its Camp for ${graceSeconds}s it collapses and the rival takes a Feat`);
});

test("Douse gives the Charred time", () => {
  expect(orderHelp.douse).toContain(`Charred for ${charSeconds}s`);
});

test("Flare gives its wind-up, push and durations as the simulation runs them", () => {
  const night = createNight("gold");
  const light = { kind: "light", target: 5 } as const;
  const lightTerms = preview(night, 0, light);
  if ("refused" in lightTerms) throw new Error(`Light refused: ${lightTerms.refused}`);
  expect(order(night, 0, light)).toBe(true);
  for (let tick = 0; tick < lightTerms.windup; tick++) step(night);
  const flare = preview(night, 0, { kind: "flare", target: 5 });
  if ("refused" in flare) throw new Error(`Flare refused: ${flare.refused}`);

  expect(flare.windup).toBe(flareWindupSeconds * second);
  expect(flarePushMultiplier).toBe(2);
  expect(orderHelp.flare).toContain(
    `After a ${flareWindupSeconds}s wind-up it doubles its push on neighboring hexes ` +
    `for ${flareSeconds}s (${pitchFlareSeconds}s with a linked Pitch).`,
  );
});

test("Forge says the first of each Craft earns a Feat", () => {
  const night = createNight("gold");
  expect(preview(night, 0, "Bellows")).toEqual({ first: true });
  expect(orderHelp.forge).toContain("The first of each on the ridge costs more and earns a Feat.");
});

test("Guard gives how long he stays, as the simulation holds him", () => {
  const night = createNight("gold");
  expect(postGuard(night, 0, 5)).toBe(true);
  const terms = preview(night, 0, { kind: "guard", target: 5 });
  expect(terms).toMatchObject({ readiness: "cooldown", wait: guardSeconds * second });
  expect(orderHelp.guard).toContain(`He stays ${guardSeconds}s before he can move.`);
});

test("the Feat banner names whose Feat, what earned it and that side's running count toward the win", () => {
  const night = createNight("gold");
  night.sides[0].feats = 3;
  night.sides[1].feats = 2;
  night.events = [
    { type: "horn", watch: 2 },
    { type: "feat", side: 0, by: "12 hexes" },
    { type: "feat", side: 0, by: "hills" },
    { type: "feat", side: 1, by: "Bellows" },
  ];
  expect(featNews(night)).toEqual([
    { side: 0, text: `Your Feat: 12 hexes. You hold 2 of ${winningFeats}.` },
    { side: 0, text: `Your Feat: Beacon Hills. You hold 3 of ${winningFeats}.` },
    { side: 1, text: `Rival Feat: first Bellows. The rival holds 2 of ${winningFeats}.` },
  ]);
  night.events = [{ type: "lit", side: 0, target: 5, fire: "Watchfire" }];
  expect(featNews(night)).toEqual([]);
});
