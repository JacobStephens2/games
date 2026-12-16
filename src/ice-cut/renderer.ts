import { sizeCanvas } from "../kit/canvas";
import type { CaptureFeedback } from "./feedback";
import type { Point } from "./geometry";
import { extent, snow, type Guide } from "./input";
import { pondSize, radius } from "./patrol";
import type { Run } from "./simulation";

function trace(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const { x, y } of points.slice(1)) ctx.lineTo(x, y);
}

const splashMs = 420;
const shatterMs = 520;

function circle(ctx: CanvasRenderingContext2D, point: Point, size: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(point.x, point.y, size, 0, Math.PI * 2);
  ctx.fill();
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const gold = document.querySelector<HTMLImageElement>("#gold")!;
  const pike = document.querySelector<HTMLImageElement>("#pike")!;
  const muskie = document.querySelector<HTMLImageElement>("#muskie")!;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const stage = canvas.parentElement!;
  let ctx: CanvasRenderingContext2D;
  let water: CanvasGradient;
  let scale: number;
  let splashes: { points: Point[]; start: number }[] = [];
  let shatter: { ice: Point[]; start: number } | null = null;

  function resize() {
    const size = stage.getBoundingClientRect().width;
    ctx = sizeCanvas(canvas, size, size);
    scale = size / extent;
    ctx.scale(scale, scale);
    ctx.translate(snow, snow);
    ctx.imageSmoothingEnabled = false;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    water = ctx.createLinearGradient(15, 0, 65, pondSize);
    water.addColorStop(0, "#2698c0");
    water.addColorStop(0.56, "#1366a3");
    water.addColorStop(1, "#103979");
  }
  resize();
  new ResizeObserver(resize).observe(stage);
  window.addEventListener("resize", resize);

  function drawIce(ice: Point[]) {
    ctx.fillStyle = "#c3eaff";
    ctx.fillRect(-snow, -snow, extent, extent);
    ctx.fillStyle = "#efffff";
    ctx.fillRect(-snow, -snow, extent, extent - 1.5);
    for (let i = 0; i < 145; i++) {
      ctx.fillStyle = i % 2 ? "#d3f1ff" : "#bde6ff";
      ctx.fillRect((i * 43 % 111) - 6, (i * 73 % 110) - 5, 0.5 + i % 3, 0.6);
    }
    trace(ctx, ice);
    ctx.closePath();
    ctx.strokeStyle = "#82c8f2";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = water;
    ctx.fill();
    ctx.clip();
    ctx.strokeStyle = "#06376966";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Faint seams, trapped bubbles and long reflections under the ice.
    ctx.fillStyle = "#99f6ff0d";
    for (const offset of [18, 23, 72, 104, 115]) {
      trace(ctx, [{ x: offset, y: 0 }, { x: offset + 4, y: 0 }, { x: offset - 54, y: 100 }, { x: offset - 61, y: 100 }]);
      ctx.fill();
    }
    ctx.strokeStyle = "#99eaff36";
    ctx.lineWidth = 0.24;
    for (let i = 0; i < 32; i++) {
      const x = (41 * i + 3) % 101;
      const y = (73 * i * i + 5) % 103;
      trace(ctx, [{ x, y }, { x: x + 4, y: y - 0.6 }, { x: x + 6, y: y - 2 }]);
      ctx.stroke();
      circle(ctx, { x: x - 2, y: y + 3 }, 0.32, "#9af8ff55");
      circle(ctx, { x: x - 1, y: y + 2 }, 0.19, "#d4fdff80");
    }
  }

  function drawGoldenFish(run: Run) {
    run.fish.forEach((point, index) => {
      const { x, y } = point;
      circle(ctx, point, 3, "#ffdf562b");
      ctx.drawImage(gold, x - 3, y - 2, 6, 4);
      ctx.globalAlpha = still.matches ? 1 : 0.55 + 0.45 * Math.sin(run.tick / 12 + index);
      ctx.fillStyle = "#fffacf";
      ctx.fillRect(x + 1.8, y - 3.6, 0.4, 2);
      ctx.fillRect(x + 1, y - 2.8, 2, 0.4);
      ctx.globalAlpha = 1;
    });
  }

  function drawPredators(run: Run) {
    for (const predator of run.predators) {
      const { x, y, direction, motion, kind } = predator;
      const sprite = kind === "Pike" ? pike : muskie;
      ctx.save();
      if (predator.roaming) {
        const { heading, wake } = predator.roaming;
        // The trail follows the actual turn, even when the Pike has just banked off a fresh cut.
        if (wake.length > 1) {
          trace(ctx, wake);
          ctx.lineWidth = 1.1;
          ctx.strokeStyle = "#85e8ff5c";
          ctx.stroke();
          for (let i = 0; i < wake.length; i += 2) circle(ctx, wake[i], 0.32 + i * 0.05, "#cefbffcc");
        }
        ctx.translate(x, y);
        ctx.rotate(heading);
        if (Math.cos(heading) < 0) ctx.scale(1, -1);
      } else {
        ctx.translate(x, y);
        if (predator.vertical) ctx.rotate(Math.PI / 2);
        ctx.scale(direction, 1);
      }
      circle(ctx, { x: 0, y: 0 }, radius + 1, kind === "Pike" ? "#ff89763b" : "#ffabfa47");
      if (!predator.roaming) {
        ctx.fillStyle = "#d9f6ff96";
        const trail = motion === "dash" ? 9 : 2;
        ctx.fillRect(-3 - trail, -0.65, trail, 0.28);
        ctx.fillRect(-4 - trail, 0.5, trail + 1, 0.28);
      }
      if (motion === "warning") {
        ctx.strokeStyle = "#fff373";
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.arc(0, 0, still.matches ? 4 : 4 + 0.45 * Math.sin(run.tick * 0.5), 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.drawImage(sprite, -3.75, -2, 7.5, 4);
      ctx.restore();
    }
  }

  // A trapped predator leaves a ring of spray; the cut that clears a Pond
  // flashes and streaks the ice that was left.
  function drawCaptureEffects(now: number) {
    if (shatter) {
      const progress = Math.max(0, now - shatter.start) / shatterMs;
      if (progress >= 1) {
        shatter = null;
      } else {
        ctx.save();
        trace(ctx, shatter.ice);
        ctx.closePath();
        ctx.clip();
        ctx.globalAlpha = 0.7 * (1 - progress);
        ctx.fillStyle = "#d8f9ff";
        ctx.fillRect(0, 0, pondSize, pondSize);
        ctx.strokeStyle = "#eefcff";
        ctx.lineWidth = 0.6;
        const drift = still.matches ? 0 : progress * 3;
        ctx.beginPath();
        for (let x = -pondSize; x < pondSize + 10; x += 16) {
          ctx.moveTo(x - drift, 0);
          ctx.lineTo(x + 27, 40);
          ctx.lineTo(x + 22, 60);
          ctx.lineTo(x + 60 + drift, pondSize);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    splashes = splashes.filter(({ start }) => now - start < splashMs);
    for (const { points, start } of splashes) {
      const progress = Math.max(0, now - start) / splashMs;
      const size = radius + 1 + (still.matches ? 0 : progress * 6);
      ctx.globalAlpha = 1 - progress;
      ctx.strokeStyle = "#ecffff";
      ctx.lineWidth = 0.45;
      for (const { x, y } of points) {
        ctx.beginPath();
        ctx.arc(x, y, size, 0, 2 * Math.PI);
        for (let shard = 0; shard < 7; shard++) {
          const dx = Math.cos(shard * 2 * Math.PI / 7);
          const dy = Math.sin(shard * 2 * Math.PI / 7);
          ctx.moveTo(x + (size + 0.8) * dx, y + (size + 0.8) * dy);
          ctx.lineTo(x + (size + 2.2) * dx, y + (size + 2.2) * dy);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  function capture({ splashes: points, shatter: ice }: CaptureFeedback, now: number) {
    if (points.length) splashes.push({ points, start: now });
    if (ice) shatter = { ice, start: now };
  }

  function reset() {
    splashes = [];
    shatter = null;
  }

  // The first lane starts below 32. Demonstrate one safe drag across the snow banks.
  function showFirstCut(run: Run) {
    if (run.pondNumber !== 1 || run.cleared || run.crack || run.tick < 60) return;
    const y = 26;
    const start = -snow / 2;
    const end = pondSize + snow / 2;
    ctx.save();
    ctx.lineWidth = 0.55;
    ctx.strokeStyle = "#c3ffffb8";
    ctx.setLineDash([1.8, 1.6]);
    trace(ctx, [{ x: start, y }, { x: end, y }]);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const x of [start, end]) {
      circle(ctx, { x, y }, 2.5, "#123667");
      circle(ctx, { x, y }, 1.65, "#86ffea");
    }
    const x = still.matches ? 50 : start + (end - start) * Math.min(0.94, 0.06 + (run.tick - 60) % 160 / 118);
    trace(ctx, [{ x: x - 1.6, y: y - 1.5 }, { x, y }, { x: x - 1.6, y: y + 1.5 }]);
    ctx.strokeStyle = "#afffee";
    ctx.lineWidth = 1.15;
    ctx.stroke();
    ctx.restore();
  }

  function draw(run: Run, guide: Guide | null, now: number) {
    ctx.save();
    drawIce(run.ice);
    drawGoldenFish(run);
    drawPredators(run);
    ctx.restore();
    drawCaptureEffects(now);
    showFirstCut(run);
    if (run.crack?.points.length) {
      trace(ctx, run.crack.points);
      ctx.lineWidth = 5 / scale;
      ctx.strokeStyle = "#0a234d";
      ctx.stroke();
      ctx.lineWidth = 2.5 / scale;
      ctx.strokeStyle = "#ecffff";
      ctx.stroke();
    }
    if (guide) {
      trace(ctx, [guide.contact, guide.cursor]);
      ctx.lineWidth = 2 / scale;
      ctx.strokeStyle = "#112344";
      ctx.stroke();
      circle(ctx, guide.cursor, 7 / scale, "#112344");
      circle(ctx, guide.cursor, 4 / scale, "#8ffff0");
    }
  }

  return { capture, draw, reset };
}
