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
