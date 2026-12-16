import type { Note } from "../kit/audio";
import type { RunResult, SimEvent } from "./simulation";
import type { Sample } from "./soundtrack";

export type PlayNotesFn = (notes: readonly Note[]) => Promise<boolean> | boolean;
/** Plays a Sampled Cue, or its synthesized notes when the sample hasn't loaded (or in ?audio=classic). */
export type PlaySampleFn = (name: Sample, fallback: readonly Note[]) => unknown;

const HIT_COOLDOWN_MS = 220;

export const SOUNDS = {
  mill: [
    { frequency: 294, seconds: 0.065, type: "triangle", volume: 0.16 },
    { frequency: 440, seconds: 0.09, type: "triangle", volume: 0.18 },
  ],
  "spawn-skirmisher": [
    { frequency: 410, seconds: 0.065, type: "triangle", volume: 0.16 },
    { frequency: 620, seconds: 0.08, type: "triangle", volume: 0.18 },
  ],
  "spawn-vanguard": [
    { frequency: 220, seconds: 0.08, type: "sawtooth", volume: 0.13 },
    { frequency: 330, seconds: 0.11, type: "triangle", volume: 0.17 },
  ],
  fortify: [
    { frequency: 180, seconds: 0.085, type: "triangle", volume: 0.19 },
    { frequency: 310, seconds: 0.11, type: "triangle", volume: 0.17 },
  ],
  capture: [
    { frequency: 523, seconds: 0.09, type: "triangle", volume: 0.18 },
    { frequency: 659, seconds: 0.09, type: "triangle", volume: 0.18 },
    { frequency: 784, seconds: 0.14, type: "triangle", volume: 0.2 },
  ],
  "enemy-capture": [
    { frequency: 330, seconds: 0.09, type: "sawtooth", volume: 0.13 },
    { frequency: 247, seconds: 0.14, type: "sawtooth", volume: 0.13 },
  ],
  hit: [
    { frequency: 135, endFrequency: 96, seconds: 0.055, type: "sawtooth", volume: 0.11 },
  ],
  "stronghold-hit": [
    { frequency: 112, endFrequency: 72, seconds: 0.09, type: "sawtooth", volume: 0.16 },
  ],
  "barricade-break": [
    { frequency: 165, endFrequency: 118, seconds: 0.08, type: "sawtooth", volume: 0.18 },
    { frequency: 82, endFrequency: 56, seconds: 0.17, type: "sawtooth", volume: 0.18 },
  ],
  win: [
    { frequency: 392, seconds: 0.1, type: "triangle", volume: 0.18 },
    { frequency: 523, seconds: 0.1, type: "triangle", volume: 0.18 },
    { frequency: 659, seconds: 0.1, type: "triangle", volume: 0.19 },
    { frequency: 784, seconds: 0.24, type: "triangle", volume: 0.2 },
  ],
  loss: [
    { frequency: 392, seconds: 0.12, type: "triangle", volume: 0.17 },
    { frequency: 311, seconds: 0.12, type: "triangle", volume: 0.16 },
    { frequency: 196, seconds: 0.25, type: "sawtooth", volume: 0.15 },
  ],
} as const satisfies Record<string, readonly Note[]>;

export interface SupplyAudio {
  playEvents(events: readonly SimEvent[], result: RunResult | null, nowMs: number): void;
  reset(): void;
}

export function createSupplyAudio(
  playNotes: PlayNotesFn,
  playSample: PlaySampleFn = (_name, notes) => playNotes(notes),
): SupplyAudio {
  let lastImpactMs = -Infinity;
  let clashes = 0;

  return {
    playEvents(events, result, nowMs) {
      let sawHit = false;
      let sawStrongholdHit = false;
      let sawMill = false;
      let sawSkirmisher = false;
      let sawVanguard = false;
      let sawFortify = false;
      let sawPlayerCapture = false;
      let sawEnemyCapture = false;
      let sawBarricadeBreak = false;

      for (const event of events) {
        switch (event.type) {
          case "hit":
            sawHit = true;
            if (event.stronghold) sawStrongholdHit = true;
            break;
          case "mill":
            if (event.side === "player") sawMill = true;
            break;
          case "spawn":
            if (event.side === "player") {
              if (event.unitType === "Vanguard") sawVanguard = true;
              else sawSkirmisher = true;
            }
            break;
          case "fortify":
            sawFortify = true;
            break;
          case "capture":
            if (event.side === "player") sawPlayerCapture = true;
            else sawEnemyCapture = true;
            break;
          case "barricade-break":
            sawBarricadeBreak = true;
            break;
        }
      }

      if (sawHit && nowMs - lastImpactMs >= HIT_COOLDOWN_MS) {
        lastImpactMs = nowMs;
        if (sawStrongholdHit) playSample("stronghold-hit", SOUNDS["stronghold-hit"]);
        else playSample(clashes++ % 2 ? "clash-2" : "clash-1", SOUNDS.hit);
      }

      if (sawMill) playSample("mill", SOUNDS.mill);
      if (sawSkirmisher) void playNotes(SOUNDS["spawn-skirmisher"]);
      if (sawVanguard) void playNotes(SOUNDS["spawn-vanguard"]);
      if (sawFortify) playSample("fortify", SOUNDS.fortify);
      if (sawPlayerCapture) void playNotes(SOUNDS.capture);
      if (sawEnemyCapture) void playNotes(SOUNDS["enemy-capture"]);
      if (sawBarricadeBreak) playSample("barricade-break", SOUNDS["barricade-break"]);
      if (result) void playNotes(SOUNDS[result]);
    },

    reset() {
      lastImpactMs = -Infinity;
      clashes = 0;
    },
  };
}
