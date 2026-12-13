import { PIKE_RADIUS, POND_SIZE } from "./pond.js";

const SNOW_X = 24;
const SNOW_Y = 42;
const SPLASH_MS = 420;
const SHATTER_MS = 520;

function trace(context, points, project) {
  context.beginPath();
  points.forEach((point, index) => {
    const { x, y } = project(point);
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
}

function drawFish(context, { x, y }, width, height, direction, pike) {
  context.save();
  context.translate(x, y);
  context.scale(width * direction, height);

  context.fillStyle = pike ? "#f8aba627" : "#ffd07330";
  context.beginPath();
  context.arc(0, 0, 1, 0, 2 * Math.PI);
  context.fill();

  context.fillStyle = pike ? "#ffa894" : "#ffd27a";
  context.beginPath();
  context.moveTo(-0.38, 0);
  context.lineTo(-0.92, -0.54);
  context.lineTo(-0.92, 0.54);
  context.closePath();
  context.fill();
  context.beginPath();
  context.ellipse(0.15, 0, 0.75, pike ? 0.33 : 0.55, 0, 0, 2 * Math.PI);
  context.fill();
  context.fillStyle = "#193442";
  context.beginPath();
  context.arc(0.59, -0.07, 0.1, 0, 2 * Math.PI);
  context.fill();
  context.restore();
}

function drawGlint(context, { x, y }, strength) {
  context.globalAlpha = strength;
  context.strokeStyle = "#ffedaf";
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(x + 3, y - 7);
  context.lineTo(x + 3, y - 1);
  context.moveTo(x, y - 4);
  context.lineTo(x + 6, y - 4);
  context.stroke();
  context.globalAlpha = 1;
}

function drawSplash(context, { x, y }, progress, travel) {
  const radius = 9 + travel * 34;
  context.globalAlpha = 1 - progress;
  context.strokeStyle = "#1f728b";
  context.lineWidth = 2;
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  for (let shard = 0; shard < 7; shard += 1) {
    const angle = shard * 2 * Math.PI / 7;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    context.moveTo(x + (radius + 4) * dx, y + (radius + 4) * dy);
    context.lineTo(x + (radius + 11) * dx, y + (radius + 11) * dy);
  }
  context.stroke();
  context.globalAlpha = 1;
}

export function createPondView(canvas) {
  const context = canvas.getContext("2d");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let width, height, scaleX, scaleY, frost, water;
  let splashes = [];
  let shatter = null;

  function resize() {
    ({ width, height } = canvas.getBoundingClientRect());
    const density = window.devicePixelRatio;
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    context.setTransform(density, 0, 0, density, 0, 0);
    scaleX = Math.max(1, width - 2 * SNOW_X) / POND_SIZE;
    scaleY = Math.max(1, height - 2 * SNOW_Y) / POND_SIZE;

    frost = context.createLinearGradient(0, 0, width * 0.5, height);
    frost.addColorStop(0, "#f2f7f7");
    frost.addColorStop(1, "#bdd6df");
    water = context.createLinearGradient(0, 0, width * 0.75, height);
    water.addColorStop(0, "#377b89");
    water.addColorStop(0.48, "#225767");
    water.addColorStop(1, "#153e52");
  }

  const project = ({ x, y }) => ({ x: SNOW_X + x * scaleX, y: SNOW_Y + y * scaleY });
  const toPond = ({ x, y }) => ({ x: (x - SNOW_X) / scaleX, y: (y - SNOW_Y) / scaleY });
  resize();
  new ResizeObserver(resize).observe(canvas);

  function animateCapture(trappedPike, clearedIce, start) {
    if (trappedPike.length) splashes.push({ positions: trappedPike, start });
    if (clearedIce) shatter = { ice: clearedIce, start };
  }

  function resetEffects() {
    splashes = [];
    shatter = null;
  }

  function drawCaptureEffects(now) {
    if (shatter) {
      const progress = Math.max(0, now - shatter.start) / SHATTER_MS;
      if (progress >= 1) {
        shatter = null;
      } else {
        context.save();
        trace(context, shatter.ice, project);
        context.closePath();
        context.clip();
        context.globalAlpha = 0.7 * (1 - progress);
        context.fillStyle = "#d8f9ff";
        context.fillRect(0, 0, width, height);
        context.strokeStyle = "#eefcff";
        context.lineWidth = 3;
        const drift = reducedMotion.matches ? 0 : progress * 18;
        context.beginPath();
        for (let x = -height; x < width + 50; x += 82) {
          context.moveTo(x - drift, 0);
          context.lineTo(x + height * 0.27, height * 0.4);
          context.lineTo(x + height * 0.22, height * 0.6);
          context.lineTo(x + height * 0.6 + drift, height);
        }
        context.stroke();
        context.restore();
      }
    }

    if (!splashes.length) return;
    splashes = splashes.filter(({ start }) => now - start < SPLASH_MS);
    for (const { positions, start } of splashes) {
      const progress = Math.max(0, now - start) / SPLASH_MS;
      const travel = reducedMotion.matches ? 0 : progress;
      for (const position of positions) drawSplash(context, project(position), progress, travel);
    }
  }

  function draw(pond, guide, now) {
    context.fillStyle = frost;
    context.fillRect(0, 0, width, height);
    context.strokeStyle = "#a5c3d0";
    context.lineWidth = 1;
    context.strokeRect(SNOW_X - 6, SNOW_Y - 6, width - 2 * (SNOW_X - 6), height - 2 * (SNOW_Y - 6));

    trace(context, pond.ice, project);
    context.closePath();
    context.fillStyle = water;
    context.fill();
    context.strokeStyle = "#4c869a";
    context.lineWidth = 2;
    context.stroke();

    context.save();
    context.clip();
    context.strokeStyle = "#b1e1e42b";
    context.lineWidth = 1;
    for (let index = 0; index < 22; index += 1) {
      const x = (index * 41) % 101;
      const y = (index * 73 + 21) % 103;
      trace(context, [{ x, y }, { x: x + 5, y: y - 1.5 }, { x: x + 8, y: y - 4 }], project);
      context.stroke();
    }
    pond.fish.forEach((position, index) => {
      const screen = project(position);
      drawFish(context, screen, 10, 9, 1, false);
      const strength = reducedMotion.matches ? 0.5 : (1 + Math.sin(now / 200 + index)) / 2;
      drawGlint(context, screen, strength);
    });
    for (const pike of pond.pike) {
      drawFish(context, project(pike), PIKE_RADIUS * scaleX, PIKE_RADIUS * scaleY, pike.direction, true);
    }
    context.restore();

    drawCaptureEffects(now);

    if (pond.cut?.points.length) {
      trace(context, pond.cut.points, project);
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = "#16394d";
      context.lineWidth = 5;
      context.stroke();
      context.strokeStyle = "#e2faff";
      context.lineWidth = 2;
      context.stroke();
    }

    if (guide) {
      const { contact, cursor } = guide;
      trace(context, [contact, cursor], (point) => point);
      context.strokeStyle = "#123748";
      context.lineWidth = 3;
      context.stroke();
      context.strokeStyle = "#d7faff";
      context.lineWidth = 1;
      context.stroke();
      context.beginPath();
      context.arc(cursor.x, cursor.y, 6, 0, 2 * Math.PI);
      context.fillStyle = "#16394d";
      context.fill();
      context.stroke();
      context.beginPath();
      context.arc(contact.x, contact.y, 4, 0, 2 * Math.PI);
      context.fillStyle = "#e2faff66";
      context.fill();
    }
  }

  return { animateCapture, draw, resetEffects, toPond };
}
