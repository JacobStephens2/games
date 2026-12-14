import { sizeCanvas } from "../kit/canvas";
import { type Point, type Run, height, width, parrying, dashing, pillarRadius } from "./simulation";

const rim = 32;
const viewWidth = width + rim * 2;
const viewHeight = height + rim * 2;

export function arenaPoint(canvas: HTMLCanvasElement, event: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width * viewWidth - rim,
    y: (event.clientY - rect.top) / rect.height * viewHeight - rim,
  };
}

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

function drawBlade(ctx: Context, p: Point, rotation: number, color: string) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(rotation);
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

function pillar(ctx: Context, p: Point) {
  ctx.save();
  ctx.translate(p.x, p.y);
  function layer(y: number, radius: number, color: string) {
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
  layer(9, pillarRadius + 3, "#140b2f99");
  layer(4, pillarRadius + 2, "#110f25");
  layer(2, pillarRadius, "#674489");
  layer(-2, pillarRadius, "#251744");
  layer(-5, pillarRadius - 3, "#463068");
  layer(-10, pillarRadius, "#1a1230");
  layer(-14, pillarRadius, "#b58aea");
  layer(-11, pillarRadius - 1, "#6a4d9f");
  layer(-12, pillarRadius - 6, "#352151");
  layer(-10, pillarRadius - 9, "#533574");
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
  const { player, blade } = run;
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
    const trail = { x: player.x - run.dashDirection.x * 62, y: player.y - run.dashDirection.y * 62 };
    line(ctx, trail, player, "#4ef9ff77", 26);
    ring(ctx, player, 31, parrying(run) ? "#fff" : "#5ff", 4);
  }
  fighter(ctx, player, true, time);
  if (!playing) {
    ctx.fillStyle = "#80ffff";
    ctx.font = '28px "Jersey 10", monospace';
    ctx.textAlign = "center";
    ctx.fillText("YOU", player.x, player.y - 48);
    ctx.fillRect(player.x - 7, player.y - 42, 14, 4);
    ctx.fillRect(player.x - 4, player.y - 38, 8, 4);
  }
  if (!blade) {
    const angle = Math.atan2(aim.y, aim.x);
    drawBlade(ctx, { x: player.x + 26, y: player.y + 3 }, Math.PI / 3, "#efacff");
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
  } else {
    if (blade.phase === "stuck") ring(ctx, blade, 21 + Math.sin(time / 110) * 3, "#f585ff");
    else {
      const tail = { x: blade.x - blade.direction.x * 54, y: blade.y - blade.direction.y * 54 };
      line(ctx, tail, blade, "#e66eff66", 11);
      line(ctx, tail, blade, "#ffe7ff99", 3);
    }
    drawBlade(ctx, blade, blade.phase === "stuck" ? 0 : time / 36, "#ffadff");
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
  let previous: Run | undefined;
  let bursts: { at: Point; start: number }[] = [];
  return (run: Run, time: number, playing: boolean, aim = run.aim) => {
    if (!playing) bursts = [];
    if (previous && previous.rivals.length > run.rivals.length) {
      for (const rival of previous.rivals) {
        if (!run.rivals.some(next => next.id === rival.id)) bursts.push({ at: rival, start: time });
      }
    }
    previous = run;
    ctx.clearRect(-rim, -rim, viewWidth, viewHeight);
    for (const p of run.pillars) pillar(ctx, p);
    drawFighters(ctx, run, time, playing, aim);
    bursts = bursts.filter(burst => time - burst.start < 320);
    for (const { at, start } of bursts) {
      const age = (time - start) / 320;
      const radius = 12 + age * 45;
      const size = 9 * (1 - age);
      ctx.fillStyle = age < 0.25 ? "#fff" : "#ff608c";
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6;
        ctx.fillRect(at.x + Math.cos(angle) * radius, at.y + Math.sin(angle) * radius, size, size);
      }
    }
  };
}
