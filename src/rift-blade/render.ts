import { sizeCanvas } from "../kit/canvas";
import { createEffects } from "./effects";
import {
  type Point, type Run, bladeRadius, blinkTarget, center, cuttingRadius, dashing, frostRadius, height, iceRadius, parrying,
  pillarRadius, pitRadius, ringRadius, width,
} from "./simulation";
import { rim, viewHeight, viewWidth } from "./view";

type Context = CanvasRenderingContext2D;

function ring(ctx: Context, p: Point, radius: number, color: string, weight = 2) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, 2 * Math.PI);
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.stroke();
}

function line(ctx: Context, from: Point, to: Point, color: string, weight: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = weight;
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

function drawBlade(ctx: Context, p: Point, rotation: number, color: string, scale = 1) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(rotation);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(-18, 8);
  ctx.lineTo(-4, -9);
  ctx.lineTo(4, -9);
  ctx.lineTo(18, 8);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillRect(-4, -9, 8, 4);
  ctx.restore();
}

function octagon(ctx: Context, y: number, radius: number, color: string) {
  const edge = radius * 0.5;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-edge, y - radius);
  ctx.lineTo(edge, y - radius);
  ctx.lineTo(radius, y - edge);
  ctx.lineTo(radius, y + edge);
  ctx.lineTo(edge, y + radius);
  ctx.lineTo(-edge, y + radius);
  ctx.lineTo(-radius, y + edge);
  ctx.lineTo(-radius, y - edge);
  ctx.fill();
}

function ice(ctx: Context, p: Point) {
  ctx.save();
  ctx.translate(p.x, p.y);
  octagon(ctx, 0, iceRadius, "#74e5ff");
  octagon(ctx, 1, iceRadius - 2, "#356bb2");
  octagon(ctx, -2, iceRadius - 5, "#599edf");
  ctx.fillStyle = "#a2eaff";
  ctx.fillRect(-24, -31, 14, 3);
  ctx.fillRect(-33, -24, 13, 3);
  ctx.fillRect(17, 23, 15, 3);
  ctx.fillRect(12, 29, 12, 3);
  ctx.fillStyle = "#d0fbff";
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(-2, -21, 4, 22);
    ctx.fillRect(-6, -14, 12, 3);
    ctx.rotate(Math.PI / 3);
  }
  ctx.restore();
}

function pit(ctx: Context, p: Point, time: number) {
  ctx.save();
  ctx.translate(p.x, p.y);
  octagon(ctx, 0, pitRadius + 6, "#672351");
  octagon(ctx, 0, pitRadius + 3, "#ff7e52");
  octagon(ctx, 0, pitRadius, "#a03155");
  octagon(ctx, 4, pitRadius - 5, "#0e0821");
  ctx.translate(0, 2 + Math.round(Math.sin(time / 215) * 2));
  ctx.fillStyle = "#ff915f";
  for (let i = 0; i < 2; i++) {
    ctx.fillRect(-9, -7, 5, 4);
    ctx.fillRect(4, -7, 5, 4);
    ctx.fillRect(-5, -3, 10, 4);
    ctx.translate(0, 9);
  }
  ctx.restore();
}

function floor(ctx: Context, run: Run, time: number) {
  for (const p of run.ice) ice(ctx, p);
  for (const p of run.pits) pit(ctx, p, time);
  if (run.frost) {
    ctx.lineCap = "round";
    line(ctx, run.frost.from, run.frost.to, "#74dcff66", frostRadius * 2);
    line(ctx, run.frost.from, run.frost.to, "#cdfcff", 4);
    ctx.lineCap = "butt";
  }
  const radius = ringRadius(run);
  if (Number.isFinite(radius)) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.moveTo(center.x + radius, center.y);
    ctx.arc(center.x, center.y, radius, 0, 2 * Math.PI);
    ctx.fillStyle = "#b0154566";
    ctx.fill("evenodd");
    ring(ctx, center, radius, "#ff6852", 7);
    ring(ctx, center, radius, "#ffda94", 2);
    ctx.restore();
  }
}

function pillar(ctx: Context, p: Point) {
  ctx.save();
  ctx.translate(p.x, p.y);
  octagon(ctx, 9, pillarRadius + 3, "#140b2f99");
  octagon(ctx, 4, pillarRadius + 2, "#110f25");
  octagon(ctx, 2, pillarRadius, "#674489");
  octagon(ctx, -2, pillarRadius, "#251744");
  octagon(ctx, -5, pillarRadius - 3, "#463068");
  octagon(ctx, -10, pillarRadius, "#1a1230");
  octagon(ctx, -14, pillarRadius, "#b58aea");
  octagon(ctx, -11, pillarRadius - 1, "#6a4d9f");
  octagon(ctx, -12, pillarRadius - 6, "#352151");
  octagon(ctx, -10, pillarRadius - 9, "#533574");
  ctx.translate(0, -12);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = "#24173d";
  ctx.fillRect(-10, -10, 20, 20);
  ctx.shadowBlur = 14;
  ctx.shadowColor = ctx.fillStyle = "#db65ff";
  ctx.fillRect(-7, -7, 14, 14);
  ctx.fillStyle = "#ffccfb";
  ctx.fillRect(-7, -7, 10, 10);
  ctx.restore();
}

function fighter(ctx: Context, p: Point, player: boolean, time: number) {
  ctx.save();
  ctx.translate(Math.round(p.x), Math.round(p.y));
  ctx.fillStyle = "#11092899";
  ctx.beginPath();
  ctx.ellipse(0, 18, 23, 7, 0, 0, 2 * Math.PI);
  ctx.fill();
  const bright = player ? "#4ef9ff" : "#ff406d";
  const shade = player ? "#118acb" : "#aa1850";
  const ink = "#130d30";
  ctx.fillStyle = ink;
  ctx.fillRect(-13, 2, 10, 17);
  ctx.fillRect(3, 2, 10, 17);
  ctx.translate(0, Math.round(Math.sin(time / 240 + p.x) * 1.5));
  // Scarf, tunic and mask
  ctx.fillStyle = shade;
  ctx.fillRect(-24, 3, 17, 8);
  ctx.fillRect(-31, 8, 14, 6);
  ctx.fillRect(-10, 2, 20, 11);
  ctx.fillStyle = bright;
  ctx.fillRect(-24, 3, 17, 3);
  ctx.fillRect(-14, 5, 28, 4);
  ctx.fillRect(-17, -15, 34, 20);
  ctx.fillRect(-12, -20, 24, 6);
  ctx.fillStyle = ink;
  ctx.fillRect(-14, -9, 28, 13);
  ctx.fillRect(-10, 2, 20, 4);
  ctx.fillStyle = player ? "#fff" : "#ffe5a7";
  ctx.fillRect(-9, -6, 6, 6);
  ctx.fillRect(3, -6, 6, 6);
  if (player) {
    ctx.fillRect(-17, -15, 34, 4);
    ctx.fillRect(-21, -18, 6, 7);
  } else {
    ctx.fillStyle = bright;
    ctx.fillRect(-17, -24, 6, 10);
    ctx.fillRect(11, -24, 6, 10);
    ctx.fillStyle = ink;
    ctx.fillRect(-9, -7, 3, 3);
    ctx.fillRect(6, -7, 3, 3);
  }
  ctx.restore();
}

function drawFighters(ctx: Context, run: Run, time: number, playing: boolean, aim: Point) {
  const { player, blades } = run;
  for (const rival of run.rivals) {
    if (rival.target) {
      ctx.setLineDash([7, 7]);
      line(ctx, rival, rival.target, "#ff587d", 3);
      ctx.setLineDash([]);
      ring(ctx, rival.target, 15, "#ff587d");
      ring(ctx, rival, 22 + rival.fireIn / 2, "#ffaf81", 3);
    }
    fighter(ctx, rival, false, time);
  }
  if (dashing(run)) {
    ring(ctx, player, 31, parrying(run) ? "#fff" : "#5ff", 4);
  }
  if (run.shields) ring(ctx, player, 28, "#ffe295", 3);
  fighter(ctx, player, true, time);
  if (!playing) {
    ctx.fillStyle = "#80ffff";
    ctx.font = '28px "Jersey 10", monospace';
    ctx.textAlign = "center";
    ctx.fillText("YOU", player.x, player.y - 48);
    ctx.fillRect(player.x - 7, player.y - 42, 14, 4);
    ctx.fillRect(player.x - 4, player.y - 38, 8, 4);
  }
  const scale = 1 + (cuttingRadius(run) - bladeRadius) / 18;
  if (!blades.length) {
    const angle = Math.atan2(aim.y, aim.x);
    drawBlade(ctx, { x: player.x + 26, y: player.y + 3 }, Math.PI / 3, "#efacff", scale);
    if (playing || aim !== run.aim) {
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(angle);
      for (let x = 38; x <= 72; x += 12) {
        ctx.fillStyle = "#82faff";
        ctx.fillRect(x, -2, 5, 4);
      }
      ctx.restore();
    }
  }
  const target = blinkTarget(run);
  for (const blade of blades) {
    if (blade.phase === "stuck") ring(ctx, blade, 21 * scale + Math.sin(time / 110) * 3, "#f585ff");
    if (blade === target) ring(ctx, blade, 29, "#67faff", 3);
    drawBlade(ctx, blade, blade.phase === "stuck" ? 0 : time / 36, "#ffadff", scale);
  }
  for (const shot of run.shots) {
    drawBlade(ctx, shot, time / 55, shot.parried ? "#63ffff" : "#ff474d");
  }
}

export function createRenderer(canvas: HTMLCanvasElement) {
  const stage = canvas.parentElement!;
  stage.style.aspectRatio = viewWidth + " / " + viewHeight;
  function resize() {
    const { width, height } = stage.getBoundingClientRect();
    const ctx = sizeCanvas(canvas, width, height);
    ctx.scale(width / viewWidth, height / viewHeight);
    ctx.translate(rim, rim);
    return ctx;
  }
  let ctx = resize();
  new ResizeObserver(() => { ctx = resize(); }).observe(stage);
  const effects = createEffects(stage);
  function draw(run: Run, time: number, playing: boolean, aim = run.aim) {
    ctx.clearRect(-rim, -rim, viewWidth, viewHeight);
    floor(ctx, run, time);
    for (const p of run.pillars) pillar(ctx, p);
    effects.draw(ctx, time);
    drawFighters(ctx, run, time, playing, aim);
  }
  return { draw, effects };
}
