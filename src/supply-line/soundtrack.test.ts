import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import type { Note } from "../kit/audio";
import { createSupplyAudio, SOUNDS } from "./audio";
import { createRun } from "./simulation";
import { samples, stemFor, takes, type Sample } from "./soundtrack";

test("the march stays calm until a stronghold is struck or the rival holds two Milepost Flags", () => {
  const run = createRun("advance");
  expect(stemFor(run)).toBe("calm");
  run.sides.enemy.hp -= 1;
  expect(stemFor(run)).toBe("intense");
  run.sides.enemy.hp = run.sides.enemy.maxHp;
  run.flags[2].owner = "enemy";
  expect(stemFor(run)).toBe("calm");
  run.flags[1].owner = "enemy";
  expect(stemFor(run)).toBe("intense");
  run.flags[1].owner = "player";
  run.sides.player.hp -= 5;
  expect(stemFor(run)).toBe("intense");
});

test("every stem and Sampled Cue ships in public/", () => {
  const urls = [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)];
  for (const url of urls) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
});

test("clashes, stronghold hits, barricade breaks, Fortify and Mill are sampled; horns and fanfares stay synthesized", () => {
  const sampled: Array<[Sample, readonly Note[]]> = [];
  const synthesized: Array<readonly Note[]> = [];
  const audio = createSupplyAudio(notes => (synthesized.push(notes), true), (name, notes) => sampled.push([name, notes]));
  const hit = { type: "hit", side: "enemy", position: 0.5, stronghold: false } as const;
  audio.playEvents([hit], null, 0);
  audio.playEvents([hit], null, 300);
  audio.playEvents([{ ...hit, stronghold: true }], null, 600);
  audio.playEvents([
    { type: "mill", side: "player" },
    { type: "fortify", side: "player", position: 0.25 },
    { type: "barricade-break", side: "enemy", position: 0.75 },
    { type: "spawn", side: "player", unitType: "Vanguard" },
    { type: "capture", side: "player", position: 0.25 },
  ], "win", 700);
  // The two clashes alternate; each sampled Cue carries its synthesized fallback.
  expect(sampled).toEqual([
    ["clash-1", SOUNDS.hit], ["clash-2", SOUNDS.hit], ["stronghold-hit", SOUNDS["stronghold-hit"]],
    ["mill", SOUNDS.mill], ["fortify", SOUNDS.fortify], ["barricade-break", SOUNDS["barricade-break"]],
  ]);
  expect(synthesized).toEqual([SOUNDS["spawn-vanguard"], SOUNDS.capture, SOUNDS.win]);
});
