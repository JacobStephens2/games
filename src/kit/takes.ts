/**
 * A Genre Slice with two soundtrack takes plays Take A on a player's first Run, then
 * alternates B, A, … across Runs and visits, remembered in localStorage under `key`.
 */
export type Take = "a" | "b";

export function takeForRun(runsBefore: number): Take {
  return runsBefore % 2 ? "b" : "a";
}

const fallbackRuns = new Map<string, number>();

/** Picks this Run's take and counts the Run. */
export function nextTake(key: string, storage: Pick<Storage, "getItem" | "setItem"> | undefined = globalThis.localStorage): Take {
  let runs: number;
  try {
    runs = Number.parseInt(storage?.getItem(key) ?? "0", 10) || 0;
    storage?.setItem(key, String(runs + 1));
  } catch {
    // Without storage every visit starts on Take A, and Runs still alternate within it.
    runs = fallbackRuns.get(key) ?? 0;
    fallbackRuns.set(key, runs + 1);
  }
  return takeForRun(runs);
}

/** The Adaptive Stem URLs of both takes for a Genre Slice: /audio/<slug>/take-<a|b>/<stem>.mp3. */
export function takeStems<Stem extends string>(slug: string, stems: readonly Stem[]) {
  const urls = (take: Take) => Object.fromEntries(stems.map(stem => [stem, `/audio/${slug}/take-${take}/${stem}.mp3`])) as Record<Stem, string>;
  return { a: urls("a"), b: urls("b") };
}
