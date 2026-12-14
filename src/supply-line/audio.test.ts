import { describe, expect, test } from "vitest";
import type { Note } from "../kit/audio";
import { createSupplyAudio, SOUNDS } from "./audio";
import type { SimEvent } from "./simulation";

describe("Supply Line playNotes audio cues", () => {
  test("plays horn and clash cues via playNotes, throttles repeated hits, and lets barricade breaks sound during hit cooldown", () => {
    const played: Array<{ notes: readonly Note[]; pan?: number }> = [];
    const audio = createSupplyAudio((notes, options) => {
      played.push({ notes, pan: options?.pan });
      return Promise.resolve(true);
    });

    // Hit sounds once and is throttled within the 220ms cooldown
    const hitEvent: SimEvent = { type: "hit", side: "enemy", position: 0.5, unitId: 1, stronghold: false, amount: 2 };
    audio.playEvents([hitEvent], null, 100);
    expect(played).toHaveLength(1);
    expect(played[0].notes).toEqual(SOUNDS.hit);

    audio.playEvents([hitEvent], null, 200);
    expect(played).toHaveLength(1);

    // A barricade break during the hit cooldown still plays its own distinct cue
    audio.playEvents([{ type: "barricade-break", side: "player", position: 0.25 }], null, 220);
    expect(played).toHaveLength(2);
    expect(played[1].notes).toEqual(SOUNDS["barricade-break"]);
    expect(played[1].notes).not.toEqual(SOUNDS.hit);

    // After 220ms, stronghold hit plays a deeper clash cue
    audio.playEvents([{ type: "hit", side: "enemy", position: 1, stronghold: true, amount: 7 }], null, 350);
    expect(played).toHaveLength(3);
    expect(played[2].notes).toEqual(SOUNDS["stronghold-hit"]);

    // Player capture and victory play horn fanfares
    audio.playEvents([{ type: "capture", side: "player", flagIndex: 0, position: 0.25 }], "win", 500);
    expect(played.map(p => p.notes)).toContainEqual(SOUNDS.capture);
    expect(played.map(p => p.notes)).toContainEqual(SOUNDS.win);

    // Reset clears cooldown so an immediate hit at t=0 plays again
    played.length = 0;
    audio.reset();
    audio.playEvents([hitEvent], null, 0);
    expect(played).toHaveLength(1);
  });

  test("distinguishes player unit horn cues, Mill build tones, Fortify lock, and enemy capture warning", () => {
    const played: Array<readonly Note[]> = [];
    const audio = createSupplyAudio(notes => {
      played.push(notes);
      return Promise.resolve(true);
    });

    audio.playEvents([
      { type: "mill", side: "player", count: 1 },
      { type: "spawn", side: "player", unitId: 1, unitType: "Skirmisher", position: 0 },
      { type: "spawn", side: "player", unitId: 2, unitType: "Vanguard", position: 0 },
      { type: "fortify", side: "player", position: 0.25 },
      { type: "capture", side: "enemy", flagIndex: 2, position: 0.75 },
    ], null, 100);

    expect(played).toEqual([
      SOUNDS.mill,
      SOUNDS["spawn-skirmisher"],
      SOUNDS["spawn-vanguard"],
      SOUNDS.fortify,
      SOUNDS["enemy-capture"],
    ]);
  });
});
