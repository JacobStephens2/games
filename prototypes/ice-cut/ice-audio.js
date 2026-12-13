import { mountAudio } from "../shared/audio.js";

const scrape = [{ frequency: 260, endFrequency: 84, seconds: 0.055, type: "sawtooth", volume: 0.08 }];
const shatter = [
  { frequency: 1160, endFrequency: 360, seconds: 0.045, type: "triangle", volume: 0.16 },
  { frequency: 650, endFrequency: 95, seconds: 0.12, type: "sawtooth", volume: 0.09 },
];
const chime = [{ frequency: 988, seconds: 0.08 }, { frequency: 1319, seconds: 0.15 }];
const fanfare = [392, 494, 587, 784].map((frequency, index) => ({
  frequency, seconds: index === 3 ? 0.24 : 0.085, type: "triangle",
}));
const snap = [
  { frequency: 220, endFrequency: 58, seconds: 0.085, type: "square", volume: 0.12 },
  { frequency: 82, endFrequency: 45, seconds: 0.15, type: "triangle", volume: 0.19 },
];

export function mountIceAudio(container) {
  const { playNotes } = mountAudio(container);
  let lastScrape = -Infinity;
  let scrapePending = false;

  return {
    async scrape(now) {
      if (scrapePending || now - lastScrape < 90) return;
      lastScrape = now;
      scrapePending = true;
      try {
        await playNotes(scrape);
      } finally {
        scrapePending = false;
      }
    },
    capture({ fishCaught, pikeTrapped }) {
      playNotes([...shatter, ...(fishCaught ? chime : []), ...(pikeTrapped ? fanfare : [])]);
    },
    loseLife() {
      playNotes(snap);
    },
  };
}
