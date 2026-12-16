import { expect, test } from "vitest";
import { drawn } from "./drawn";
import { moveUnit, useAbility, type Tile } from "./encounter";
import { friendlyFireQuestion, friendlyHarm } from "./friendly-fire";

const at = (x: number, y: number): Tile => ({ x, y });

test("a Line Shot at an ally hits it", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .. .V .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  expect(friendlyHarm(before, useAbility(before, "marksman", "shot", at(3, 3))))
    .toEqual([{ role: "vanguard", unit: "Vanguard", amount: 2, down: false }]);
});

test("a piercing Line Shot from high ground carries through the swarm into an ally", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    ^M .. .k .. .T .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  expect(friendlyHarm(before, useAbility(before, "marksman", "shot", at(2, 3))))
    .toEqual([{ role: "tactician", unit: "Tactician", amount: 3, down: true }]);
});

test("a Shield Bash into an ally hits it and pushes it", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .M .. .. .. ..
    .. .. .. .V .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  expect(friendlyHarm(before, useAbility(before, "vanguard", "bash", at(3, 5))))
    .toEqual([{ role: "marksman", unit: "Marksman", amount: 1, down: false }]);
});

test("a Shield Bash that shoves the swarm into an ally Bumps the ally", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .M .. .. .. ..
    .. .. .. .r .. .. .. ..
    .. .. .. .V .. .. .. ..
    .. .. .. .. .. .. .. ..`);
  expect(friendlyHarm(before, useAbility(before, "vanguard", "bash", at(3, 5))))
    .toEqual([{ role: "marksman", unit: "Marksman", amount: 1, down: false }]);
});

test("a Pull that drags an ally into a pit neutralizes it", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .T o. .M .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .V ..`);
  expect(friendlyHarm(before, useAbility(before, "tactician", "pull", at(2, 3))))
    .toEqual([{ role: "marksman", unit: "Marksman", amount: 3, down: true }]);
});

test("a Pull blocked by an ally Bumps the ally", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .T .. .M .k .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .V ..`);
  expect(friendlyHarm(before, useAbility(before, "tactician", "pull", at(3, 3))))
    .toEqual([{ role: "marksman", unit: "Marksman", amount: 1, down: false }]);
});

test("a Swap that puts an ally on fire burns it", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    *T .. .V .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .M ..`);
  expect(friendlyHarm(before, useAbility(before, "tactician", "swap", at(2, 3))))
    .toEqual([{ role: "vanguard", unit: "Vanguard", amount: 1, down: false }]);
});

test("a move into fire burns the unit that moves", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .V *. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .M ..`);
  expect(friendlyHarm(before, moveUnit(before, "vanguard", at(1, 3))))
    .toEqual([{ role: "vanguard", unit: "Vanguard", amount: 1, down: false }]);
});

test("a command that spares the squad has no Friendly Fire", () => {
  const before = drawn(`
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .M .. .. .k .. .. .. ..
    .. .. .. .. .. .. .. ..
    .T .. .. .. .. .. .. ..
    .. .. .. .. .. .. .. ..
    .. .. .. .. .. .. .V ..`);
  expect(friendlyHarm(before, useAbility(before, "marksman", "shot", at(3, 3)))).toEqual([]);
  expect(friendlyHarm(before, useAbility(before, "tactician", "cover", at(2, 5)))).toEqual([]);
  expect(friendlyHarm(before, moveUnit(before, "vanguard", at(5, 7)))).toEqual([]);
});

test("the question names each ally hurt and how", () => {
  expect(friendlyFireQuestion([{ role: "vanguard", unit: "Vanguard", amount: 2, down: false }]))
    .toBe("This hits your Vanguard for 2. Confirm?");
  expect(friendlyFireQuestion([
    { role: "vanguard", unit: "Vanguard", amount: 1, down: false },
    { role: "marksman", unit: "Marksman", amount: 3, down: true },
  ])).toBe("This hits your Vanguard for 1 and neutralizes your Marksman. Confirm?");
});
