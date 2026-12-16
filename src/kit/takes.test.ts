import { expect, test } from "vitest";
import { nextTake, takeForRun, takeStems } from "./takes";

test("the first Run plays Take A, then Runs alternate B, A, B", () => {
  expect([0, 1, 2, 3].map(takeForRun)).toEqual(["a", "b", "a", "b"]);
});

test("the alternation carries across visits through localStorage, per Genre Slice", () => {
  const saved = new Map<string, string>();
  const storage = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => void saved.set(key, value) };
  expect([nextTake("games:x-runs", storage), nextTake("games:x-runs", storage)]).toEqual(["a", "b"]);
  expect(nextTake("games:y-runs", storage)).toBe("a");
  expect(nextTake("games:x-runs", storage)).toBe("a");
});

test("blocked storage still alternates within the visit", () => {
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => {} };
  const first = nextTake("games:z-runs", blocked);
  expect(nextTake("games:z-runs", blocked)).not.toBe(first);
});

test("take stems follow the public/audio/<slug>/take-<a|b>/ layout", () => {
  expect(takeStems("watchfires", ["calm", "intense"]).b).toEqual({
    calm: "/audio/watchfires/take-b/calm.mp3", intense: "/audio/watchfires/take-b/intense.mp3",
  });
});
