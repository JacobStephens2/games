import { dashing, type Point, type Run } from "./simulation";

// Trail flecks and impact sparks share a bounded pool. Overwrite the oldest
// particle if a large Multi-Blade burst fills it before the trails fade.
export function createEffects(stage: HTMLElement) {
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
    const kill = run.kills > previous.kills;
    const parry = run.deflections > previous.deflections;
    if (kill) {
      for (const rival of previous.rivals) {
        if (!run.rivals.some(r => r.id === rival.id)) burst(rival, time, "#ff557d", 66);
      }
    }
    if (parry || run.shields < previous.shields) burst(run.player, time, parry ? "#64ffff" : "#ffe295", 60);
    if (!motion.matches && (kill || parry)) {
      stage.animate([
        { transform: "translate(3px, -3px) scale(1.015)" },
        { transform: "translate(-2px, 2px)" },
        { transform: "none" },
      ], 125);
    }
  }

  function draw(ctx: CanvasRenderingContext2D, time: number) {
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
