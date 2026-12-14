export function getSeed(url = window.location.href, now = new Date()) {
  const seed = new URL(url).searchParams.get("seed");
  if (seed) return seed;

  const year = String(now.getFullYear()).padStart(4, "0");
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function freshSeed() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function createRandom(seed: string) {
  // Fold the Seed into a 32-bit FNV-1a state before running Mulberry32.
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  }

  function nextFloat() {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }

  const range = (min: number, max: number) => min + nextFloat() * (max - min);
  const nextInt = (min: number, max: number) => Math.floor(range(min, max + 1));

  function pick<T>(items: readonly T[]): T {
    if (!items.length) throw new RangeError("Cannot pick from an empty list");
    return items[nextInt(0, items.length - 1)];
  }

  function shuffle<T>(items: readonly T[]) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = nextInt(0, i);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  return { nextFloat, nextInt, range, pick, shuffle };
}
