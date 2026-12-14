import { center, dashing, unit, type Point, type Run } from "./simulation";

// Trail flecks and impact sparks share a bounded pool. Overwrite the oldest
// particle if a large Multi-Blade burst fills it before the trails fade.
export function createEffects(stage: Pick<HTMLElement, "animate">) {
  const particles = Array.from({ length: 256 }, () => ({
    x: 0, y: 0, dx: 0, dy: 0, start: 0, duration: 0, size: 0, color: "",
  }));
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let cursor = 0;

  function emit(at: Point, time: number, color: string, size: number, duration: number, dx = 0, dy = 0) {
    const particle = particles[cursor];
    cursor = (cursor + 1) % particles.length;
    particle.x = at.x;
    particle.y = at.y;
    particle.dx = dx;
    particle.dy = dy;
    particle.start = time;
    particle.duration = duration;
    particle.size = size;
    particle.color = color;
  }

  function burst(at: Point, time: number, color: string, radius: number) {
    for (let i = 0; i < 20; i++) {
      const angle = i * Math.PI / 10;
      const distance = i % 2 ? radius : radius * 0.7;
      emit(at, time, color, 10, 300, Math.cos(angle) * distance, Math.sin(angle) * distance);
    }
  }

  function update(previous: Run, run: Run) {
    const time = performance.now();
    if (dashing(run)) emit(run.player, time, "#5ffaff", 25, 155);
    for (const blade of run.blades) {
      if (blade.phase !== "stuck") emit(blade, time, "#ff9afa", 13, 125);
    }
    for (const { at, radius } of run.blasts) burst(at, time, "#ffb55a", radius);
    const kill = run.killPositions.length > 0;
    const parry = run.deflections > previous.deflections;
    const blocked = run.shields < previous.shields;
    for (const point of run.killPositions) burst(point, time, "#ff557d", 66);
    if (parry || blocked) burst(run.player, time, parry ? "#64ffff" : "#ffe295", 60);
    if (!motion.matches && (kill || parry)) {
      const impact = run.killPositions[0];
      const { x, y } = impact
        ? unit({ x: center.x - impact.x, y: center.y - impact.y })
        : { x: 1, y: -1 };
      stage.animate([
        { transform: `translate(${3 * x}px, ${3 * y}px) scale(1.015)` },
        { transform: `translate(${-2 * x}px, ${-2 * y}px)` },
        { transform: "none" },
      ], 125);
    }
    return { kill, parry, blocked };
  }

  function draw(ctx: Pick<CanvasRenderingContext2D, "fillRect" | "fillStyle" | "globalAlpha">, time: number) {
    for (const p of particles) {
      if (!p.duration) continue;
      const age = Math.max(0, (time - p.start) / p.duration);
      if (age >= 1) {
        p.duration = 0;
        continue;
      }
      const travel = 1 - (1 - age) ** 2;
      const size = p.size * (1 - age);
      ctx.globalAlpha = 1 - age;
      ctx.fillStyle = age < 0.2 ? "#fff" : p.color;
      ctx.fillRect(p.x + p.dx * travel - size / 2, p.y + p.dy * travel - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  function reset() {
    for (const p of particles) p.duration = 0;
  }

  return { update, draw, reset };
}
