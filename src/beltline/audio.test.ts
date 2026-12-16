import { existsSync } from "node:fs";
import { expect, test } from "vitest";
import { stepsPerSecond } from "../kit/timestep";
import { sampledCues, samples, stemFor, takes } from "./audio";

test("the intense stem comes in for the last 30 seconds of a Contract", () => {
  expect(stemFor(150 * stepsPerSecond)).toBe("calm");
  expect(stemFor(30 * stepsPerSecond)).toBe("calm");
  expect(stemFor(30 * stepsPerSecond - 1)).toBe("intense");
  expect(stemFor(0)).toBe("intense");
});

test("every stem and Sampled Cue ships in public/", () => {
  const urls = [...Object.values(takes).flatMap(Object.values), ...Object.values(samples)];
  for (const url of urls) expect(existsSync(new URL(`../../public${url}`, import.meta.url)), url).toBe(true);
});

test("placing, demolishing, a delivery and a stall are sampled; turns and Contract fanfares stay synthesized", () => {
  expect(sampledCues).toEqual(["place", "demolish", "delivery", "stall"]);
  for (const cue of ["turn", "contractCleared", "victory", "defeat"]) expect(Object.keys(samples)).not.toContain(cue);
});
