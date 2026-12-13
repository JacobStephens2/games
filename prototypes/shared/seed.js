export function getSeed(url = window.location.href, now = new Date()) {
  const seed = new URL(url).searchParams.get("seed");
  if (seed !== null) return seed;

  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function createRandomSeed() {
  const parts = Array.from(crypto.getRandomValues(new Uint32Array(2)));
  return parts.map((part) => part.toString(16).padStart(8, "0")).join("");
}

export function createRandom(seed) {
  // FNV-1a folds the seed label into a 32-bit starting state.
  let state = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }

  // Mulberry32 advances that state and produces a value in [0, 1).
  function next() {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }

  const range = (min, max) => min + next() * (max - min);
  const int = (min, max) => Math.floor(range(min, max + 1));

  function shuffle(items) {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const pick = int(0, index);
      [shuffled[index], shuffled[pick]] = [shuffled[pick], shuffled[index]];
    }
    return shuffled;
  }

  return Object.assign(next, { int, range, shuffle });
}
