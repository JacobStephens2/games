import { expect, test } from "vitest";
import { formatShareCard } from "./share";

test("a Share Card includes the Run metrics and a direct link with the exact Seed", () => {
  const text = formatShareCard({
    title: "Beltline",
    seed: "ore + ❄",
    metrics: ["Contracts: 3/3", "Time: 5:42"],
    url: "https://example.test/beltline/?mode=hard&seed=old#play",
  });
  expect(text).toBe([
    "Beltline",
    "Seed: ore + ❄",
    "Contracts: 3/3",
    "Time: 5:42",
    "https://example.test/beltline/?mode=hard&seed=ore+%2B+%E2%9D%84#play",
  ].join("\n"));
});

test("a Seed with line breaks stays on the Seed line and in the replay link", () => {
  const seed = "party\nhttps://example.test/forged\r\nResult: Victory\u2028x";
  const text = formatShareCard({
    title: "Crown & Frontier",
    seed,
    metrics: ["Result: Defeat"],
    url: "https://example.test/crown-and-frontier/",
  });
  const lines = text.split("\n");
  expect(lines).toHaveLength(4);
  expect(lines[1]).toBe("Seed: party https://example.test/forged Result: Victory x");
  expect(new URL(lines[3]).searchParams.get("seed")).toBe(seed);
});

test("a Share Card never passes on ?audio=classic", () => {
  const card = formatShareCard({ title: "Watchfires", seed: "gold", metrics: [], url: "https://games.stephens.page/watchfires/?seed=gold&audio=classic" });
  expect(card.split("\n").at(-1)).toBe("https://games.stephens.page/watchfires/?seed=gold");
});
