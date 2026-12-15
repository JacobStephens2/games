import type { Note } from "../kit/audio";
import type { mountHud } from "../kit/hud";
import type { Run } from "./simulation";

const scrape: Note[] = [
  { frequency: 260, endFrequency: 84, seconds: 0.055, type: "sawtooth", volume: 0.08 },
];
const shatter: Note[] = [
  { frequency: 1160, endFrequency: 360, seconds: 0.045, type: "triangle", volume: 0.16 },
  { frequency: 650, endFrequency: 95, seconds: 0.12, type: "sawtooth", volume: 0.09 },
];
const chime = [{ frequency: 988, seconds: 0.08 }, { frequency: 1319, seconds: 0.15 }];
const fanfare: Note[] = [392, 494, 587, 784].map((frequency, index) => ({
  frequency, seconds: index === 3 ? 0.24 : 0.085, type: "triangle",
}));
const snap: Note[] = [
  { frequency: 220, endFrequency: 58, seconds: 0.085, type: "square", volume: 0.12 },
  { frequency: 82, endFrequency: 45, seconds: 0.15, type: "triangle", volume: 0.19 },
];

export function createCues(playNotes: ReturnType<typeof mountHud>["playNotes"]) {
  let lastScrape = -Infinity;
  return (before: Run, run: Run) => {
    if (before.pondNumber !== run.pondNumber) lastScrape = -Infinity;
    if (run.hitstop > before.hitstop) {
      void playNotes(snap);
    } else if (run.cleared > before.cleared) {
      const caught = run.fishCaught > before.fishCaught;
      const trapped = run.predators.length < before.predators.length;
      void playNotes([...shatter, ...(caught ? chime : []), ...(trapped ? fanfare : [])]);
    } else if (run.crack?.points.length && run.crack !== before.crack && run.tick - lastScrape >= 6) {
      lastScrape = run.tick;
      void playNotes(scrape, { waitForActivation: false });
    }
  };
}
