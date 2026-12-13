import assert from "node:assert/strict";
import { test } from "node:test";
import * as simulation from "../prototypes/sunset-claim/simulation.js";

const { startRun } = simulation;

test("the shared seed fixes the island and raid edge with only the Campfire and its neighbors revealed", () => {
  const day = startRun("ember");
  assert.deepEqual(startRun("ember"), day);
  assert.notDeepEqual(startRun("salt").tiles, day.tiles);
  assert.equal(day.tiles.length, 49);
  assert.equal(day.tiles[24].terrain, "Campfire");
  assert.deepEqual(day.tiles.flatMap((tile, index) => tile.revealed ? [index] : []), [17, 23, 24, 25, 31]);
  assert.ok(["North", "East", "South", "West"].includes(day.raid.edge));
  assert.equal(day.phase, "Day");
  assert.equal(day.daylight, 6);
});

test("Day actions reveal and harvest adjacent tiles and spend resources on both defenses", () => {
  const { act } = simulation;
  const start = startRun("ember");
  const forest = start.tiles.findIndex((tile) => tile.revealed && tile.terrain === "Forest");
  const quarry = start.tiles.findIndex((tile) => tile.revealed && tile.terrain === "Quarry");
  const shrine = start.tiles.findIndex((tile) => tile.revealed && tile.terrain === "Relic Shrine");
  const meadow = start.tiles.findIndex((tile) => tile.revealed && tile.terrain === "Meadow");

  assert.equal(act(start, 0), start);
  assert.equal(act(start, meadow, "Wall"), start);
  const explored = act(start, 10);
  assert.equal(explored.tiles[10].revealed, true);
  assert.equal(start.tiles[10].revealed, false);
  assert.equal(explored.daylight, 5);

  const supplied = act(act(act(explored, forest), quarry), shrine);
  assert.deepEqual(supplied.resources, { Wood: 3, Stone: 2, Relics: 1 });
  assert.equal(supplied.daylight, 2);
  assert.equal(act(supplied, shrine), supplied);

  const walled = act(supplied, meadow, "Wall");
  assert.equal(walled.tiles[meadow].building.kind, "Wall");
  assert.equal(walled.daylight, 1);
  assert.equal(act(walled, meadow, "Watchtower"), walled);
  const night = act(walled, forest, "Watchtower");
  assert.equal(night.tiles[forest].building.kind, "Watchtower");
  assert.deepEqual(night.resources, { Wood: 0, Stone: 0, Relics: 1 });
  assert.equal(night.daylight, 0);
  assert.equal(night.phase, "Night");
  assert.equal(act(night, 14), night);
});

test("an early End Day sends unopposed raiders from the telegraphed edge to the Campfire", () => {
  const { endDay, tickNight } = simulation;
  const start = startRun("ember");
  const night = endDay(start);
  assert.equal(night.phase, "Night");
  assert.equal(night.daylight, 0);
  assert.equal(night.raid.edge, "East");
  assert.deepEqual(night, endDay(startRun("ember")));

  const landing = tickNight(night);
  assert.equal(landing.raid.position, 27);
  const advance = tickNight(landing);
  assert.equal(advance.raid.position, 26);
  const finish = tickNight(tickNight(advance));
  assert.equal(finish.raid.position, 24);
  assert.equal(finish.campfireHealth, 0);
  assert.equal(finish.phase, "Complete");
  assert.equal(tickNight(finish), finish);
});

test("a Wall buys time for a Watchtower to stop the raid before it damages the Campfire", () => {
  const { act, endDay, tickNight } = simulation;
  const supplies = act(act(startRun("ember"), 17), 31);
  const defended = act(act(supplies, 25, "Wall"), 17, "Watchtower");
  const night = endDay(defended);
  const clash = tickNight(tickNight(tickNight(night)));
  assert.equal(clash.raid.position, 25);
  assert.equal(clash.tiles[25].building.health, 1);
  assert.equal(clash.raid.raiders, 2);

  const brokenWall = tickNight(clash);
  assert.equal(brokenWall.raid.position, 25);
  assert.equal(brokenWall.tiles[25].building, null);
  assert.equal(brokenWall.raid.raiders, 1);

  const finish = tickNight(brokenWall);
  assert.equal(finish.raid.raiders, 0);
  assert.equal(finish.campfireHealth, 3);
  assert.equal(finish.phase, "Complete");
  assert.deepEqual(finish, tickNight(tickNight(tickNight(tickNight(tickNight(night))))));
});
