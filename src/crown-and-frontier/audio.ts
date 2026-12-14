import { type SimEvent } from "./rules";

export type TonePlayer = (frequency: number, seconds?: number, type?: OscillatorType) => Promise<boolean> | boolean;
export type OrderAudioKind = "build" | "queue" | "move" | "attack" | "gather" | "error";

interface ScheduledNote {
  frequency: number;
  seconds: number;
  type: OscillatorType;
  delayMs: number;
}

export interface AudioCues {
  playOrder(kind: OrderAudioKind): void;
  playEvents(events: readonly SimEvent[], nowMs: number): void;
  reset(): void;
}

export function createAudioCues(playTone: TonePlayer): AudioCues {
  let lastCombatMs = -Infinity;
  let lastSlainMs = -Infinity;
  let lastContestedMs = -Infinity;
  let lastKeepAlertMs = -Infinity;
  const timers = new Set<number>();

  function scheduleSequence(notes: readonly ScheduledNote[]): void {
    for (const note of notes) {
      if (note.delayMs <= 0) {
        void playTone(note.frequency, note.seconds, note.type);
      } else {
        const id = window.setTimeout(() => {
          timers.delete(id);
          void playTone(note.frequency, note.seconds, note.type);
        }, note.delayMs);
        timers.add(id);
      }
    }
  }

  return {
    playOrder(kind) {
      switch (kind) {
        case "build":
          scheduleSequence([
            { frequency: 240, seconds: 0.07, type: "triangle", delayMs: 0 },
            { frequency: 330, seconds: 0.08, type: "triangle", delayMs: 55 },
          ]);
          break;
        case "queue":
          void playTone(520, 0.06, "triangle");
          break;
        case "move":
          void playTone(360, 0.05, "sine");
          break;
        case "attack":
          void playTone(470, 0.06, "triangle");
          break;
        case "gather":
          void playTone(420, 0.05, "sine");
          break;
        case "error":
          void playTone(165, 0.08, "sawtooth");
          break;
      }
    },

    playEvents(events, nowMs) {
      for (const event of events) {
        switch (event.type) {
          case "runEnded":
            if (event.result === "victory") {
              scheduleSequence([
                { frequency: 523, seconds: 0.12, type: "triangle", delayMs: 0 },
                { frequency: 659, seconds: 0.12, type: "triangle", delayMs: 110 },
                { frequency: 784, seconds: 0.28, type: "triangle", delayMs: 220 },
              ]);
            } else if (event.result === "defeat") {
              scheduleSequence([
                { frequency: 293, seconds: 0.14, type: "sawtooth", delayMs: 0 },
                { frequency: 220, seconds: 0.16, type: "sawtooth", delayMs: 140 },
                { frequency: 165, seconds: 0.30, type: "triangle", delayMs: 290 },
              ]);
            } else {
              scheduleSequence([
                { frequency: 392, seconds: 0.14, type: "triangle", delayMs: 0 },
                { frequency: 392, seconds: 0.20, type: "sine", delayMs: 150 },
              ]);
            }
            return;

          case "shrineCaptured":
            if (event.side === "player") {
              scheduleSequence([
                { frequency: 523, seconds: 0.11, type: "triangle", delayMs: 0 },
                { frequency: 659, seconds: 0.16, type: "triangle", delayMs: 95 },
              ]);
            } else {
              scheduleSequence([
                { frequency: 310, seconds: 0.12, type: "sawtooth", delayMs: 0 },
                { frequency: 220, seconds: 0.18, type: "sawtooth", delayMs: 110 },
              ]);
            }
            break;

          case "shrineNeutralized":
            void playTone(392, 0.09, "sine");
            break;

          case "shrineCountdownMilestone":
            scheduleSequence([
              { frequency: 880, seconds: 0.11, type: "sine", delayMs: 0 },
              { frequency: 880, seconds: 0.15, type: "sine", delayMs: 140 },
            ]);
            break;

          case "shrineContested":
            if (nowMs - lastContestedMs >= 3000) {
              lastContestedMs = nowMs;
              void playTone(680, 0.09, "triangle");
            }
            break;

          case "keepUnderAttack":
            if (event.side === "player" && nowMs - lastKeepAlertMs >= 3500) {
              lastKeepAlertMs = nowMs;
              scheduleSequence([
                { frequency: 260, seconds: 0.12, type: "sawtooth", delayMs: 0 },
                { frequency: 210, seconds: 0.14, type: "sawtooth", delayMs: 115 },
              ]);
            }
            break;

          case "techResearched":
            scheduleSequence([
              { frequency: 587, seconds: 0.09, type: "triangle", delayMs: 0 },
              { frequency: 880, seconds: 0.15, type: "triangle", delayMs: 85 },
            ]);
            break;

          case "buildingBuilt":
            if (event.side === "player") {
              scheduleSequence([
                { frequency: 349, seconds: 0.08, type: "triangle", delayMs: 0 },
                { frequency: 440, seconds: 0.11, type: "triangle", delayMs: 75 },
              ]);
            }
            break;

          case "unitSlain":
            if (nowMs - lastSlainMs >= 260) {
              lastSlainMs = nowMs;
              void playTone(145, 0.07, "triangle");
            }
            break;

          case "combatHit":
            if (nowMs - lastCombatMs >= 220) {
              lastCombatMs = nowMs;
              void playTone(event.ranged ? 620 : 195, event.ranged ? 0.04 : 0.05, event.ranged ? "triangle" : "sawtooth");
            }
            break;
        }
      }
    },

    reset() {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      lastCombatMs = -Infinity;
      lastSlainMs = -Infinity;
      lastContestedMs = -Infinity;
      lastKeepAlertMs = -Infinity;
    },
  };
}
