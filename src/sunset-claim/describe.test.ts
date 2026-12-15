import { expect, test } from "vitest";
import {
  describeEvents, describeTile, draftSummary, draftTitle, forecast, landing, scorecardRows, shareMetrics, whyNot,
} from "./describe";
import { act, createIsland, endDay, tickNight, type Island } from "./island";
import { type Boon } from "./rules";

// Seed "ember": Relic Shrine north of the Campfire (17), Quarry west (23), Meadow east (25), Forest south (31).
const ember = () => createIsland("ember");
const stocked = (island: Island): Island => ({ ...island, stock: { Wood: 20, Stone: 20, Relics: 0 } });

const holding = (island: Island, ...boons: Boon[]): Island => ({ ...island, boons });

test("a landing names its shore, and its row or column unless it is a corner", () => {
  expect([0, 6, 42, 48].map(landing)).toEqual([
    "north-west corner", "north-east corner", "south-west corner", "south-east corner",
  ]);
  expect([3, 44, 21, 34].map(landing)).toEqual([
    "north shore, column 4", "south shore, column 3", "west shore, row 4", "east shore, row 5",
  ]);
});

test("the forecast lists tonight's raids by archetype, strength and landing", () => {
  const island = ember();
  expect(forecast(island)).toEqual(["2 Skirmishers from the south shore, column 3"]);
  const ram = { kind: "Ram" as const, path: [27, 26, 25, 24], step: -1, count: 1 };
  const second = { ...island, raids: [...island.raids, ram] };
  expect(forecast(second)).toEqual([
    "2 Skirmishers from the south shore, column 3", "1 Ram from the east shore, row 4",
  ]);
});

test("the cursor tile reads as what is there and what the tool in hand would do", () => {
  const island = ember();
  // Tile 31 is the last step of tonight's Skirmisher vector, which the board marks too.
  expect(describeTile(island, 31, "Gather"))
    .toBe("Forest at row 5, column 4. Harvest it for 3 Wood. On tonight's Skirmisher vector.");
  expect(describeTile(island, 17, "Gather")).toBe("Relic Shrine at row 3, column 4. Claim its Relic.");
  expect(describeTile(island, 10, "Gather")).toBe("Fog at row 2, column 4. Explore it.");
  expect(describeTile(island, 3, "Gather")).toBe("Fog at row 1, column 4. Too deep to explore yet.");
  expect(describeTile(island, 24, "Gather")).toBe("Campfire at row 4, column 4, 3 of 3 health. Raiders march here.");
  expect(describeTile(island, 25, "Palisade")).toBe("Meadow at row 4, column 5. A Palisade costs 1 Wood and 1 Stone.");
  expect(describeTile(stocked(island), 25, "Palisade")).toBe("Meadow at row 4, column 5. Build a Palisade here.");
  expect(describeTile(stocked(island), 23, "Brazier")).toBe("Quarry at row 4, column 3. A Brazier needs open Meadow.");
  expect(describeTile(island, 30, "Gather")).toBe("Fog at row 5, column 3. Explore it. On tonight's Skirmisher vector.");

  const built = act(act(stocked(island), 25, "Watchtower"), 31, "Gather");
  expect(describeTile(built, 25, "Gather")).toBe("Watchtower at row 4, column 5. Volleys rout 1 raider within 2 tiles.");
  const lit = act(built, 31, "Brazier");
  expect(describeTile(lit, 25, "Gather"))
    .toBe("Watchtower at row 4, column 5, lit by a Brazier. Volleys rout 2 raiders within 2 tiles.");
  expect(describeTile(lit, 31, "Gather"))
    .toBe("Brazier at row 5, column 4. Lights the Watchtowers around it. On tonight's Skirmisher vector.");
  const cleared = act(lit, 23, "Gather");
  expect(describeTile(act(cleared, 23, "Palisade"), 23, "Gather"))
    .toBe("Palisade at row 4, column 3. Stands 2 more strikes.");
});

test("a press that does nothing says why", () => {
  const island = ember();
  expect(whyNot(island, 3, "Gather")).toBe("That Fog is too deep to explore yet. Explore beside revealed land.");
  expect(whyNot(island, 25, "Gather")).toBe("Nothing to gather on Meadow.");
  expect(whyNot(island, 25, "Watchtower")).toBe("A Watchtower costs 2 Wood and 1 Stone. You hold 0 Wood and 0 Stone.");
  expect(whyNot(stocked(island), 31, "Watchtower")).toBe("A Watchtower needs open Meadow.");
  expect(whyNot(endDay(island), 31, "Gather")).toBe("Night has fallen. The island waits for dawn.");
});

test("events read as short sentences, and a quiet Night tick still reports the march", () => {
  const island = ember();
  expect(describeEvents(act(island, 10, "Gather"))).toBe("Explored the Fog: Meadow.");
  expect(describeEvents(act(island, 31, "Gather"))).toBe("Gathered 3 Wood.");
  expect(describeEvents(act(island, 17, "Gather"))).toBe("Claimed a Relic.");
  expect(describeEvents(act(stocked(island), 25, "Brazier"))).toBe("Brazier built. Its light lifts the Fog from 5 tiles.");
  const night = endDay(island);
  expect(describeEvents(night)).toBe("Night falls. Raiders make for the shore.");
  expect(describeEvents(tickNight(night))).toBe("Raiders march on the Campfire.");
  const event = (...events: Island["events"]): Island => ({ ...night, events });
  expect(describeEvents(event(
    { type: "strike", raid: 0, tile: 30, structure: "Palisade", broke: false },
    { type: "volley", watchtower: 25, raid: 0, tile: 37, routed: 1, lit: false },
  ))).toBe("Skirmishers strike a Palisade. A volley routs 1 Skirmisher.");
  const rams: Island = { ...night, raids: [{ kind: "Ram", path: [27, 26, 25, 24], step: 1, count: 2 }] };
  expect(describeEvents({ ...rams, events: [
    { type: "strike", raid: 0, tile: 25, structure: "Watchtower", broke: true },
    { type: "volley", watchtower: 31, raid: 0, tile: 26, routed: 0, lit: false },
    { type: "breach", raid: 0, damage: 2 },
  ] })).toBe("Rams smash a Watchtower. A volley glances off the Rams' armor. The Campfire takes 2 damage.");
  expect(describeEvents({ ...island, night: 2, events: [{ type: "dawn" }] })).toBe("The Campfire held. Daylight 2 of 5.");
});

test("the Share Card's metrics give the outcome, the haul and the score", () => {
  const victory: Island = {
    ...ember(), phase: "Victory", night: 5, campfire: 2,
    result: { relics: 3, nightsSurvived: 5, structures: 4, score: 690 },
  };
  expect(scorecardRows(victory)).toEqual([
    ["Nights survived", "5/5"], ["Relics", "3"], ["Structures standing", "4"], ["Campfire", "2/3"],
    ["Dawn Boons", "None"], ["Score", "690"],
  ]);
  expect(shareMetrics(victory)).toEqual([
    "Victory", "Nights survived: 5/5", "Relics: 3", "Structures standing: 4", "Campfire: 2/3", "Dawn Boons: None",
    "Score: 690",
  ]);
  // The Dawn Boons drafted read in the order they were drafted, and Banked Coals shows in the Campfire's limit.
  expect(shareMetrics(holding(victory, "Far Sight", "Banked Coals")).slice(4, 6))
    .toEqual(["Campfire: 2/4", "Dawn Boons: Far Sight, Banked Coals"]);
  const defeat: Island = {
    ...ember(), phase: "Defeat", night: 2, campfire: 0,
    result: { relics: 1, nightsSurvived: 1, structures: 1, score: 160 },
  };
  expect(shareMetrics(defeat).slice(0, 2)).toEqual(["Defeat on Night 2", "Nights survived: 1/5"]);
  expect(scorecardRows(ember())).toEqual([]);
  expect(shareMetrics(ember())).toEqual([]);
});

test("the cursor tile reads the rules as the Run's Dawn Boons leave them", () => {
  const island = ember();
  expect(describeTile(holding(island, "Rich Harvest"), 31, "Gather"))
    .toBe("Forest at row 5, column 4. Harvest it for 4 Wood. On tonight's Skirmisher vector.");
  expect(describeTile({ ...holding(island, "Banked Coals"), campfire: 4 }, 24, "Gather"))
    .toBe("Campfire at row 4, column 4, 4 of 4 health. Raiders march here.");
  const built = act(stocked(island), 25, "Watchtower");
  expect(describeTile(holding(built, "Far Sight"), 25, "Gather"))
    .toBe("Watchtower at row 4, column 5. Volleys rout 1 raider within 3 tiles.");
  const lit = act(stocked(island), 25, "Brazier");
  expect(describeTile(lit, 25, "Gather")).toBe("Brazier at row 4, column 5. Lights the Watchtowers around it.");
  expect(describeTile(holding(lit, "Ember Splash"), 25, "Gather")).toBe(
    "Brazier at row 4, column 5. Lights the Watchtowers around it. Its embers rout 1 raider of every raid in its light.",
  );
});

test("a draft, falling embers and salvage read as short sentences, and a press before the draft says to draft", () => {
  const island = ember();
  expect(describeEvents({ ...island, events: [{ type: "draft", boon: "Long Dawn" }] }))
    .toBe("Drafted Long Dawn. Every Daylight gives 1 more action.");
  const night = endDay(island);
  expect(describeEvents({ ...night, events: [
    { type: "strike", raid: 0, tile: 30, structure: "Watchtower", broke: true },
    { type: "salvage", tile: 30, structure: "Watchtower" },
    { type: "embers", raid: 0, tile: 37, routed: 1 },
  ] })).toBe("Skirmishers break a Watchtower. Salvaged 2 Wood and 1 Stone. Embers rout 1 Skirmisher.");
  expect(whyNot({ ...island, offer: ["Long Dawn", "Far Sight", "Salvage"] }, 31, "Gather"))
    .toBe("Draft a Dawn Boon to start the day.");
});

test("the draft names the Night survived and says what the Campfire carries into the day", () => {
  const dawn: Island = { ...ember(), night: 2, campfire: 1, offer: ["Long Dawn", "Far Sight", "Salvage"] };
  expect(draftTitle(dawn)).toBe("Night 1 survived");
  expect(draftSummary(dawn))
    .toBe("The Campfire holds at 1 of 3 health. Draft 1 of 3 Dawn Boons for the rest of the Run.");
  expect(draftSummary({ ...holding(dawn, "Banked Coals"), night: 5, campfire: 4 }))
    .toBe("The Campfire holds at 4 of 4 health. Draft 1 of 3 Dawn Boons for the rest of the Run.");
});
