import { expect, test } from "vitest";
import { createDirector, stepDirector } from "./director";
import { bodies } from "./rules";

test("pressure triggers a 3–5s peak, then fading intensity buys 30–45s of rest", () => {
  let director = createDirector("granite");
  const tick = (pressure: number) => {
    director = stepDirector(director, pressure, null);
    return director;
  };
  for (let i = 0; i < 600; i++) expect(tick(0).phase).toBe("Build Up");
  expect(tick(100).phase).toBe("Sustain Peak");
  let peak = 0;
  while (director.phase === "Sustain Peak" && peak <= 300) {
    tick(0);
    peak++;
  }
  expect(peak).toBeGreaterThanOrEqual(180);
  expect(peak).toBeLessThanOrEqual(300);
  expect(director.phase).toBe("Peak Fade");
  expect(tick(100).phase).toBe("Peak Fade");
  for (let i = 0; director.phase === "Peak Fade" && i < 600; i++) {
    expect(tick(0).spawn).toBeNull();
  }
  expect(director.phase).toBe("Relax");
  let rest = 0;
  while (director.phase === "Relax" && rest <= 2700) {
    tick(0);
    if (director.phase === "Relax") expect(director.spawn).toBeNull();
    rest++;
  }
  expect(rest).toBeGreaterThanOrEqual(1800);
  expect(rest).toBeLessThanOrEqual(2700);
  expect(director.phase).toBe("Build Up");
});

test("extraction overrides Relax with every archetype and accelerates pursuit", () => {
  let director = createDirector("quartz");
  director.phase = "Relax";
  director.remaining = 2400;
  const spawns: string[] = [];
  for (let remaining = 3600; remaining > 3000; remaining--) {
    director = stepDirector(director, 0, remaining);
    if (director.spawn) spawns.push(director.spawn);
  }
  expect(spawns.slice(0, 4)).toEqual(["Runner", "Spitter", "Runner", "Charger"]);
  expect(new Set(spawns)).toEqual(new Set(Object.keys(bodies)));
  let last = 0;
  for (let remaining = 600; remaining > 0; remaining--) {
    director = stepDirector(director, 0, remaining);
    if (director.spawn) last++;
  }
  expect(last).toBeGreaterThan(spawns.length);
});
