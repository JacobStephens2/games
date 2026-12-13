import assert from "node:assert/strict";
import { test } from "node:test";
import * as simulation from "../prototypes/sunset-claim/simulation.js";

const { startRun } = simulation;

function resolveNight(day) {
  let state = simulation.endDay(day);
  for (let beat = 0; beat < 10 && state.phase === "Night"; beat += 1) {
    state = simulation.tickNight(state);
  }
  assert.notEqual(state.phase, "Night", "the siege must resolve");
  return state;
}

test("five defended Nights broaden the raids and award Victory with the intact structure bonus", () => {
  const { act } = simulation;
  let day = startRun("ember");
  day = act(act(act(day, 17), 31), 23);
  day = act(act(day, 25, "Wall"), 17, "Watchtower");
  const waves = [];

  for (let number = 1; number <= 5; number += 1) {
    assert.equal(day.phase, "Day");
    assert.equal(day.day, number);
    if (number > 1) assert.equal(day.daylight, 6);
    const counts = day.raids.map((raid) => raid.raiders);
    assert.equal(new Set(day.raids.map((raid) => raid.edge)).size, counts.length);
    waves.push([counts.length, counts.reduce((total, count) => total + count, 0)]);

    if (number === 2) {
      for (const index of [16, 16, 10, 10]) day = act(day, index);
      day = act(day, 23, "Watchtower");
    }
    day = resolveNight(day);
    assert.equal(day.daysSurvived, number);
  }

  assert.deepEqual(waves, [[1, 3], [2, 5], [2, 7], [3, 9], [4, 12]]);
  assert.equal(day.phase, "Victory");
  assert.deepEqual(day.result, { relics: 1, daysSurvived: 5, score: 470 });
  assert.equal(simulation.tickNight(day), day);
});

test("Defeat on Night 3 counts the two earlier Nights and only structures still standing", () => {
  const { act } = simulation;
  let day = startRun("ember");
  for (const index of [17, 31, 23]) day = act(day, index);
  day = act(act(day, 25, "Wall"), 17, "Watchtower");
  const secondDay = resolveNight(day);
  const thirdDay = resolveNight(secondDay);
  assert.equal(thirdDay.campfireHealth, 2);
  const defeat = resolveNight(thirdDay);
  assert.equal(defeat.phase, "Defeat");
  assert.deepEqual(defeat.result, { relics: 1, daysSurvived: 2, score: 210 });
});

test("the shared seed fixes the island and raid edge with only the Campfire and its neighbors revealed", () => {
  const day = startRun("ember");
  assert.deepEqual(startRun("ember"), day);
  assert.notDeepEqual(startRun("salt").tiles, day.tiles);
  assert.equal(day.tiles.length, 49);
  assert.equal(day.tiles[24].terrain, "Campfire");
  assert.deepEqual(day.tiles.flatMap((tile, index) => tile.revealed ? [index] : []), [17, 23, 24, 25, 31]);
  assert.ok(["North", "East", "South", "West"].includes(day.raids[0].edge));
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
  assert.equal(night.raids[0].edge, "East");
  assert.deepEqual(night, endDay(startRun("ember")));

  const landing = tickNight(night);
  assert.equal(landing.raids[0].position, 27);
  const advance = tickNight(landing);
  assert.equal(advance.raids[0].position, 26);
  const breach = tickNight(tickNight(advance));
  assert.equal(breach.raids[0].position, 24);
  assert.deepEqual(breach.events, [{ kind: "CampfireHit", position: 24 }]);
  const finish = tickNight(breach);
  assert.equal(finish.campfireHealth, 0);
  assert.equal(finish.phase, "Defeat");
  assert.deepEqual(finish.result, { relics: 0, daysSurvived: 0, score: 0 });
  assert.equal(tickNight(finish), finish);
});

test("a Wall buys time for a Watchtower to stop the raid before it damages the Campfire", () => {
  const { act, endDay, tickNight } = simulation;
  const supplies = act(act(startRun("ember"), 17), 31);
  const defended = act(act(supplies, 25, "Wall"), 17, "Watchtower");
  const night = endDay(defended);
  const clash = tickNight(tickNight(tickNight(night)));
  assert.equal(clash.raids[0].position, 25);
  assert.equal(clash.tiles[25].building.health, 1);
  assert.equal(clash.raids[0].raiders, 2);

  const brokenWall = tickNight(clash);
  assert.equal(brokenWall.raids[0].position, 25);
  assert.equal(brokenWall.tiles[25].building, null);
  assert.equal(brokenWall.raids[0].raiders, 1);

  const defendedCampfire = tickNight(brokenWall);
  assert.equal(defendedCampfire.raids[0].raiders, 0);
  const finish = tickNight(defendedCampfire);
  assert.equal(finish.campfireHealth, 3);
  assert.equal(finish.phase, "Day");
  assert.equal(finish.day, 2);
  assert.deepEqual(finish, resolveNight(defended));
});
