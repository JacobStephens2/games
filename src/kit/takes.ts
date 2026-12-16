/**
 * A Genre Slice with several soundtrack takes plays Take A on a player's first Run, then
 * rotates through the rest in order (A, B, A, … for two; A, B, C, A, … for three) across Runs
 * and visits, remembered in localStorage under `key`.
 */
export type Take = "a" | "b" | "c";

/** The usual pair. A Genre Slice with a third take passes its own list. */
export const twoTakes = ["a", "b"] as const;

export function takeForRun<T extends Take = "a" | "b">(runsBefore: number, takes: readonly T[] = twoTakes as unknown as readonly T[]): T {
  return takes[runsBefore % takes.length];
}

const fallbackRuns = new Map<string, number>();

/** Picks this Run's take and counts the Run. */
export function nextTake<T extends Take = "a" | "b">(
  key: string,
  storage: Pick<Storage, "getItem" | "setItem"> | undefined = globalThis.localStorage,
  takes: readonly T[] = twoTakes as unknown as readonly T[],
): T {
  let runs: number;
  try {
    runs = Number.parseInt(storage?.getItem(key) ?? "0", 10) || 0;
    storage?.setItem(key, String(runs + 1));
  } catch {
    // Without storage every visit starts on Take A, and Runs still rotate within it.
    runs = fallbackRuns.get(key) ?? 0;
    fallbackRuns.set(key, runs + 1);
  }
  return takeForRun(runs, takes);
}

/** The Adaptive Stem URLs of each take for a Genre Slice: /audio/<slug>/take-<letter>/<stem>.mp3. */
export function takeStems<Stem extends string, T extends Take = "a" | "b">(
  slug: string,
  stems: readonly Stem[],
  takes: readonly T[] = twoTakes as unknown as readonly T[],
) {
  const urls = (take: T) => Object.fromEntries(stems.map(stem => [stem, `/audio/${slug}/take-${take}/${stem}.mp3`])) as Record<Stem, string>;
  return Object.fromEntries(takes.map(take => [take, urls(take)])) as Record<T, Record<Stem, string>>;
}
