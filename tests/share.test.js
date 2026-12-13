import assert from "node:assert/strict";
import test from "node:test";
import { formatWhatsAppResult } from "../prototypes/shared/share.js";

test("formats the title, seed, scores and a URL that opens the same seed", () => {
  assert.equal(formatWhatsAppResult({
    title: "Ice Cut",
    seed: "first snow+❄",
    scores: ["Score: 42", "Turns: 5"],
    url: "https://fun.stephens.page/ice-cut/?mode=practice#result",
  }), [
    "Ice Cut",
    "Seed: first snow+❄",
    "Score: 42",
    "Turns: 5",
    "https://fun.stephens.page/ice-cut/?mode=practice&seed=first+snow%2B%E2%9D%84#result",
  ].join("\n"));

  const seededUrl = "https://fun.stephens.page:443/ice-cut/?seed=first%20snow%2B%E2%9D%84#result";
  const result = formatWhatsAppResult({
    title: "Ice Cut",
    seed: "first snow+❄",
    scores: ["Score: 42"],
    url: seededUrl,
  });
  assert.equal(result.split("\n").at(-1), seededUrl);
});
