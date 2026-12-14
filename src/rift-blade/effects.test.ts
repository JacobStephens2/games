import { afterEach, expect, test, vi } from "vitest";
import { createEffects } from "./effects";
import { pitRadius, startRun, step, type Point } from "./simulation";

afterEach(() => vi.unstubAllGlobals());

test("kills on opposite sides punch the arena away from the impact", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const run = startRun("impact");
  function punchX(x: number) {
    const animate = vi.fn();
    createEffects({ animate }).update(run, { ...run, killPositions: [{ x, y: 240 }] });
    const [frames] = animate.mock.calls[0];
    return Number(frames[0].transform.match(/translate\(([-\d.]+)px/)[1]);
  }
  expect(punchX(10)).toBeGreaterThan(0);
  expect(punchX(710)).toBeLessThan(0);
});

test("a simultaneous kill adds no sparks to an unrelated pit death", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const run = startRun("impact");
  const pit = run.pits[0];
  const falling = { ...run.rivals[1], x: pit.x - pitRadius - 0.1, y: pit.y };
  const target = { ...run.rivals[0], x: 360, y: 375, fireIn: 25 };
  run.rivals = [target, falling];

  function sparks(blade: boolean) {
    const next = step(run, { blade });
    expect(next.kills).toBe(Number(blade));
    expect(next.rivals.some(r => r.id === falling.id)).toBe(false);
    const effects = createEffects({ animate: vi.fn() });
    effects.update(run, next);
    const points: Point[] = [];
    effects.draw({
      fillStyle: "",
      globalAlpha: 1,
      fillRect(x, y, w, h) { points.push({ x: x + w / 2, y: y + h / 2 }); },
    }, 0);
    return (at: Point) => points.filter(p => Math.hypot(p.x - at.x, p.y - at.y) < 2).length;
  }
  const strike = sparks(true);
  expect(strike(target)).toBeGreaterThan(0);
  expect(strike(falling)).toBe(sparks(false)(falling));
});
