import { expect, test } from "vitest";
import {
  endTurn, fullGridIntegrity, squadOf, squadRoles, swarmOf, type Encounter, type Outcome,
} from "./encounter";
import { createOperation, draftPerk, encounterCount, progress, scorecard, type Operation } from "./operation";
import { perkIds, type PerkId } from "./perks";

const seeds = Array.from({ length: 30 }, (_, i) => `operation-${i}`);

// The Encounter in play, finished by hand: a rout leaves no swarm standing, anything else leaves the board be.
function finished(operation: Operation, outcome: Outcome, changes: Partial<Encounter> = {}): Operation {
  const { encounter } = operation;
  const units = outcome === "routed" ? squadOf(encounter) : encounter.units;
  return progress(operation, { ...encounter, units, ...changes, outcome });
}
const firstOffer = (operation: Operation) => draftPerk(operation, operation.offer![0]);

test("a Seed always starts the same Operation: Encounter 1 of 3 at full Grid Integrity with no Perks", () => {
  const operation = createOperation("first snow");
  expect(operation).toEqual(createOperation("first snow"));
  expect(operation.encounter).not.toEqual(createOperation("second snow").encounter);
  expect(operation).toMatchObject({ seed: "first snow", encounterNumber: 1, offer: null, outcome: null });
  expect(operation.encounter).toMatchObject({ turn: 1, gridIntegrity: fullGridIntegrity, perks: [], outcome: null });
  expect(squadOf(operation.encounter).map(unit => unit.hp)).toEqual([5, 3, 3]);
  expect(encounterCount).toBe(3);
});

test("a command that leaves the Encounter undecided leaves the Operation in play", () => {
  const operation = createOperation("first snow");
  const next = progress(operation, endTurn(operation.encounter));
  expect(next).toMatchObject({ encounterNumber: 1, offer: null, outcome: null });
  expect(next.encounter.turn).toBe(2);
  // The Operation it came from is untouched.
  expect(operation.encounter.turn).toBe(1);
});

test.each(seeds)("Seed %s: winning an Encounter opens a Perk Draft of three Perks the Seed picks", seed => {
  const won = finished(createOperation(seed), "routed");
  expect(won).toMatchObject({ encounterNumber: 1, outcome: null });
  expect(won.offer).toHaveLength(3);
  expect(new Set(won.offer).size).toBe(3);
  for (const perk of won.offer!) expect(perkIds).toContain(perk);
  expect(finished(createOperation(seed), "held").offer).toEqual(won.offer);
});

test("different Seeds offer different Perk Drafts", () => {
  const offers = seeds.map(seed => finished(createOperation(seed), "routed").offer!.join());
  expect(new Set(offers).size).toBeGreaterThan(5);
});

test("drafting a Perk starts the next Encounter with Grid Integrity, the squad's HP and its losses carried over", () => {
  const first = createOperation("carry");
  const [vanguard, , tactician] = squadOf(first.encounter);
  // The Marksman fell, the Vanguard is hurt and two Relay Node hits landed.
  const won = finished(first, "held", {
    gridIntegrity: 4, turn: 6, units: [{ ...vanguard, hp: 2 }, tactician, ...swarmOf(first.encounter)],
  });
  const perk = won.offer!.find(id => id !== "armor-plating")!;
  const second = draftPerk(won, perk);

  expect(second).toMatchObject({ encounterNumber: 2, offer: null, outcome: null });
  expect(second.encounter).toMatchObject({ turn: 1, gridIntegrity: 4, perks: [perk], outcome: null });
  expect(squadOf(second.encounter).map(({ role, hp, moved, acted }) => ({ role, hp, moved, acted }))).toEqual([
    { role: "vanguard", hp: 2, moved: false, acted: false },
    { role: "tactician", hp: squadRoles.tactician.hp, moved: false, acted: false },
  ]);
  // A new board, dealt by the same Seed every time.
  expect(second.encounter.board).not.toEqual(first.encounter.board);
  expect(draftPerk(won, perk)).toEqual(second);
});

test("each Encounter of an Operation faces a bigger swarm than the last", () => {
  const first = createOperation("escalate");
  const second = firstOffer(finished(first, "routed"));
  const third = firstOffer(finished(second, "routed"));
  expect([first, second, third].map(operation => swarmOf(operation.encounter).length)).toEqual([3, 4, 5]);
  expect(third.encounterNumber).toBe(3);
});

test("the third Encounter starts with what the squad carried out of the second, not the first", () => {
  const first = createOperation("carry twice");
  const second = firstOffer(finished(first, "routed", { gridIntegrity: 5 }));
  expect(second.encounter.gridIntegrity).toBe(5);
  // In Encounter 2 the Tactician falls, the Marksman is hurt and two more Relay Node hits land.
  const [vanguard, marksman] = squadOf(second.encounter);
  const held = finished(second, "held", {
    gridIntegrity: 3, turn: 6, units: [vanguard, { ...marksman, hp: 1 }, ...swarmOf(second.encounter)],
  });
  const perk = held.offer!.find(id => id !== "armor-plating")!;
  const third = draftPerk(held, perk);

  expect(third.encounterNumber).toBe(3);
  expect(third.encounter).toMatchObject({ turn: 1, gridIntegrity: 3, outcome: null });
  expect(third.encounter.perks).toEqual([...second.encounter.perks, perk]);
  expect(squadOf(third.encounter).map(({ role, hp }) => ({ role, hp }))).toEqual([
    { role: "vanguard", hp: vanguard.hp }, { role: "marksman", hp: 1 },
  ]);
  expect(third.encounter.board).not.toEqual(second.encounter.board);
});

test("a Perk already drafted is not offered again", () => {
  for (const seed of seeds) {
    const second = firstOffer(finished(createOperation(seed), "routed"));
    const again = finished(second, "routed");
    expect(again.offer).toHaveLength(3);
    expect(again.offer).not.toContain(second.encounter.perks[0]);
  }
});

test("only a Perk on offer can be drafted, and only while the Perk Draft is open", () => {
  const operation = createOperation("offer");
  expect(() => draftPerk(operation, "armor-plating")).toThrow(RangeError);
  const won = finished(operation, "routed");
  const refused = perkIds.find(perk => !won.offer!.includes(perk))!;
  expect(() => draftPerk(won, refused)).toThrow(RangeError);
  expect(() => draftPerk(firstOffer(won), won.offer![1])).toThrow(RangeError);
});

test("Armor Plating patches up 1 HP on every squad unit still standing when it is drafted", () => {
  const seed = seeds.find(each => finished(createOperation(each), "routed").offer!.includes("armor-plating"))!;
  const first = createOperation(seed);
  const [vanguard, marksman] = squadOf(first.encounter);
  const won = finished(first, "routed", { units: [{ ...vanguard, hp: 1 }, marksman] });
  const second = draftPerk(won, "armor-plating");
  expect(squadOf(second.encounter).map(({ role, hp }) => ({ role, hp }))).toEqual([
    { role: "vanguard", hp: 2 }, { role: "marksman", hp: squadRoles.marksman.hp + 1 },
  ]);
});

test("winning the third Encounter wins the Operation, with no Perk Draft to follow", () => {
  let operation = createOperation("victory");
  operation = firstOffer(finished(operation, "routed"));
  operation = firstOffer(finished(operation, "held"));
  expect(operation).toMatchObject({ encounterNumber: 3, outcome: null });
  expect(operation.encounter.perks).toHaveLength(2);

  const victory = finished(operation, "held", { gridIntegrity: 1 });
  expect(victory).toMatchObject({ encounterNumber: 3, outcome: "victory", offer: null });
  expect(() => draftPerk(victory, perkIds[0])).toThrow(RangeError);
});

test.each(["grid-lost", "squad-lost"] as const)("an Encounter that ends %s loses the Operation at once", lost => {
  const first = createOperation("defeat");
  expect(finished(first, lost)).toMatchObject({ encounterNumber: 1, outcome: "defeat", offer: null });
  const second = firstOffer(finished(first, "routed"));
  expect(finished(second, lost)).toMatchObject({ encounterNumber: 2, outcome: "defeat", offer: null });
});

test("the scorecard totals Grid Integrity left, turns used and swarm neutralized across the Operation", () => {
  const first = createOperation("score");
  expect(scorecard(first)).toEqual({
    outcome: null, encountersWon: 0, gridIntegrity: 6, turnsUsed: 1, neutralized: 0, swarmFaced: 3, perks: [],
  });

  // Encounter 1: routed on turn 4. Encounter 2: held through turn 6 with one swarm unit neutralized.
  const second = firstOffer(finished(first, "routed", { turn: 4, gridIntegrity: 5 }));
  expect(scorecard(second)).toMatchObject({ encountersWon: 1, turnsUsed: 5, neutralized: 3, swarmFaced: 7 });
  const [perk] = second.encounter.perks;
  const held = finished(second, "held", {
    turn: 6, gridIntegrity: 3, units: second.encounter.units.filter(unit => unit.id !== "ram-2"),
  });
  const third = firstOffer(held);
  // Encounter 3: Grid Integrity collapses on turn 2 with nothing neutralized.
  const lost = finished(third, "grid-lost", { turn: 2, gridIntegrity: 0 });
  expect(scorecard(lost)).toEqual({
    outcome: "defeat", encountersWon: 2, gridIntegrity: 0, turnsUsed: 12, neutralized: 4, swarmFaced: 12,
    perks: [perk, third.encounter.perks[1]],
  });
});

test.each(seeds.slice(0, 8))("Seed %s: an Operation played the same way ends the same way", seed => {
  // End every turn, draft the first Perk on offer.
  function play() {
    let operation = createOperation(seed);
    while (!operation.outcome) {
      operation = operation.offer
        ? firstOffer(operation)
        : progress(operation, endTurn(operation.encounter));
    }
    return operation;
  }
  const operation = play();
  expect(play()).toEqual(operation);
  const perks: PerkId[] = scorecard(operation).perks;
  expect(perks).toHaveLength(operation.encounterNumber - 1);
  expect(["victory", "defeat"]).toContain(operation.outcome);
});

test("Last Stand carries both starting perks through the first draft", () => {
  const operation = createOperation("remix:bridge");
  const next = firstOffer(finished(operation, "routed"));
  expect(next.encounter.gridIntegrity).toBe(3);
  expect(next.encounter.perks.slice(0, 2)).toEqual(["servo-legs", "breaching-bash"]);
  expect(new Set(next.encounter.perks).size).toBe(3);
});
