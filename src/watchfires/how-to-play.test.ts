import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { charSeconds, graceSeconds, guardSeconds, watchSeconds } from "./rules";

// The How to play list is static HTML. Tie each number in it to the rule it describes,
// so a balance change in rules.ts cannot leave the page teaching the old numbers.
const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");

test.each([
  `four ${watchSeconds}-second <b>Watches</b>`,
  `leave it Charred for ${charSeconds}s`,
  `cut from its Camp for ${graceSeconds}s collapses`,
  `He moves every ${guardSeconds}s`,
])("How to play says %s", phrase => {
  expect(page).toContain(phrase);
});
