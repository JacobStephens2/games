import { sizeCanvas } from "../kit/canvas";
import type { Point } from "./geometry";
import { extent, snow, type Guide } from "./input";
import { pondSize, radius } from "./patrol";
import type { Run } from "./simulation";

function trace(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const { x, y } of points.slice(1)) ctx.lineTo(x, y);
}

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
      ctx.translate(x, y);
      ctx.scale(direction, 1);
      circle(ctx, { x: 0, y: 0 }, radius + 1, kind === "Pike" ? "#ff89763b" : "#ffabfa47");
      ctx.fillStyle = "#d9f6ff96";
      const trail = motion === "dash" ? 9 : 2;
      ctx.fillRect(-3 - trail, -0.65, trail, 0.28);
      ctx.fillRect(-4 - trail, 0.5, trail + 1, 0.28);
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

  return (run: Run, guide: Guide | null) => {
    ctx.save();
    drawIce(run.ice);
    drawGoldenFish(run);
    drawPredators(run);
    ctx.restore();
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
  };
}
